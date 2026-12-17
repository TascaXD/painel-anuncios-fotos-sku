const fs = require('node:fs');
const path = require('node:path');

const TITLE_LIMIT = 65;
const EXPECTED_MARKERS = ['TÍTULO', 'DESCRIÇÃO RESUMIDA', 'DESCRIÇÃO LONGA', 'ESPECIFICAÇÕES TÉCNICAS'];
const OBS_MARKERS = ['OBS', 'OBS DO GEMINI'];
const FORBIDDEN_PATTERNS = [
  { name: 'Syma', regex: /\bsyma\b/i },
  { name: 'garantia', regex: /\bgarantias?\b/i },
  { name: 'observação interna de cadastro', regex: /\b(?:conforme\s+(?:o\s+)?cadastro|cadastrad[oa]s?\s+(?:tamb[eé]m\s+)?(?:comercialmente\s+)?como)\b/i }
];
const PLACEHOLDER_REGEX = /aguardando confirma[çc][ãa]o/i;
const ALLOWED_HTML_TAGS = new Set(['p', 'strong', 'h2', 'ul', 'li', 'br']);

function normalizeForCheck(text) {
  return String(text || '').normalize('NFKC').replace(/[\u200B-\u200D\uFEFF\u00AD]/g, '');
}

function extractValidHttpsUrls(text) {
  const candidates = String(text || '').match(/https:\/\/[^\s)<>"']+/gi) || [];
  const valid = [];
  for (const raw of candidates) {
    const cleaned = raw.replace(/[.,;:]+$/, '');
    try {
      const parsed = new URL(cleaned);
      if (parsed.protocol === 'https:' && parsed.hostname.includes('.') && !/^\.|\.$/.test(parsed.hostname)) {
        valid.push(cleaned);
      }
    } catch {
      // URL inválida ignorada.
    }
  }
  return valid;
}

/**
 * Faz o parse de um texto de grupo (1 a 5 SKUs) no formato do Painel de anúncios.
 * Aceita marcador final `OBS` ou `OBS DO GEMINI`.
 */
function parseGrupoTexto(text) {
  const source = String(text || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
  const headings = [...source.matchAll(/^SKU[ \t]+([^\s]+)[ \t]*$/gm)];
  if (!headings.length || headings[0].index !== 0 || headings.length > 5) {
    throw new Error('O arquivo deve conter de 1 a 5 SKUs separados por cabeçalhos como SKU 58547.');
  }

  const seen = new Set();
  for (const heading of headings) {
    if (seen.has(heading[1])) {
      throw new Error('O SKU ' + heading[1] + ' está repetido.');
    }
    seen.add(heading[1]);
  }

  return headings.map((heading, index) => {
    const sku = heading[1];
    const block = source.slice(heading.index + heading[0].length, headings[index + 1]?.index);
    const markerRegex = /^(TÍTULO|DESCRIÇÃO RESUMIDA|DESCRIÇÃO LONGA|ESPECIFICAÇÕES TÉCNICAS|OBS(?: DO GEMINI)?)[ \t]*$/gm;
    const matches = [...block.matchAll(markerRegex)];

    const validMarkers = matches.length === 5 &&
      EXPECTED_MARKERS.every((expected, i) => matches[i][1] === expected) &&
      OBS_MARKERS.includes(matches[4][1]);

    if (!validMarkers) {
      throw new Error('Os campos do SKU ' + sku + ' estão incompletos ou fora de ordem.');
    }

    const values = matches.map((match, i) => block.slice(match.index + match[0].length, matches[i + 1]?.index).trim());
    if (values.some(value => !value)) {
      throw new Error('Há um campo vazio no SKU ' + sku + '.');
    }

    const notes = values[4].split(/\n(?=- )/).map(line => line.replace(/^- /, '').trim()).filter(Boolean);
    const review = notes.find(note => /^Conferência(?: do (?:Antigravity|Codex))?:/i.test(note) && extractValidHttpsUrls(note).length > 0) || null;
    const pending = notes.some(note => /^Pendência de revisão:/i.test(note));

    return {
      sku,
      title: values[0],
      shortDescription: values[1],
      longDescription: values[2],
      specs: values[3],
      obsRaw: values[4],
      values: values.slice(0, 4),
      notes,
      review,
      pending
    };
  });
}

/**
 * Valida um anúncio individual já parseado e retorna { sku, errors, warnings, pending, titleLength }.
 */
function validarAnuncio(ad) {
  const errors = [];
  const warnings = [];
  const titleLength = ad.title.length;
  const fieldNames = ['TÍTULO', 'DESCRIÇÃO RESUMIDA', 'DESCRIÇÃO LONGA', 'ESPECIFICAÇÕES TÉCNICAS'];
  const normalizedValues = ad.values.map(normalizeForCheck);

  if (/<\/?[a-zA-Z][^>]*>/.test(ad.title)) {
    errors.push('HTML não permitido no campo TÍTULO.');
  }

  ad.values.forEach((value, idx) => {
    const normalized = normalizedValues[idx];
    if (/javascript\s*:/i.test(normalized)) {
      errors.push(`Protocolo javascript: proibido no campo ${fieldNames[idx]}.`);
    }
    if (/https?:\/\//i.test(normalized)) {
      errors.push(`URL não permitida no campo ${fieldNames[idx]} (mantenha links apenas na OBS).`);
    }
    if (idx > 0) {
      let forbiddenAttrReported = false;
      for (const match of value.matchAll(/<\/?([a-zA-Z][a-zA-Z0-9-]*)\b([^>]*)>/g)) {
        const tagName = match[1];
        const attrs = match[2] || '';
        if (!ALLOWED_HTML_TAGS.has(tagName.toLowerCase())) {
          errors.push(`Tag HTML proibida <${tagName}> no campo ${fieldNames[idx]}.`);
        }
        if (!forbiddenAttrReported && (/\bon[a-z]+\s*=/i.test(attrs) || /javascript\s*:/i.test(attrs) || /\b(href|src|style)\s*=/i.test(attrs))) {
          errors.push(`Atributo ou protocolo HTML proibido no campo ${fieldNames[idx]}.`);
          forbiddenAttrReported = true;
        }
      }
    }
  });

  const placeholderFields = normalizedValues
    .map((val, idx) => (PLACEHOLDER_REGEX.test(val) ? idx : -1))
    .filter(idx => idx !== -1);

  if (!ad.pending) {
    if (!ad.review) {
      errors.push('Falta linha "- Conferência do Antigravity: ... https://..." na OBS.');
    }
    if (titleLength > TITLE_LIMIT) {
      errors.push(`Título com ${titleLength} caracteres (máximo ${TITLE_LIMIT}).`);
    }

    placeholderFields.forEach(idx => {
      errors.push(`Campo ${fieldNames[idx]} contém "Aguardando confirmação" sem linha "- Pendência de revisão:" na OBS.`);
    });

    normalizedValues.forEach((normalized, idx) => {
      const visible = normalized.replace(/<\/?[a-z][^>]*>/gi, ' ').replace(/&nbsp;/gi, ' ');
      for (const rule of FORBIDDEN_PATTERNS) {
        if (rule.regex.test(normalized) || rule.regex.test(visible)) {
          errors.push(`Menção proibida a "${rule.name}" no campo ${fieldNames[idx]}.`);
        }
      }
    });

    if (!ad.shortDescription.includes(`<strong>${ad.title}</strong>`)) {
      warnings.push('DESCRIÇÃO RESUMIDA não contém <strong>[Título Exato]</strong>.');
    }
    if (!ad.longDescription.includes(`<h2>${ad.title}</h2>`)) {
      warnings.push('DESCRIÇÃO LONGA não contém <h2>[Título Exato]</h2>.');
    }
    if (!ad.longDescription.includes(`<strong>${ad.title}</strong>`)) {
      warnings.push('DESCRIÇÃO LONGA não contém <strong>[Título Exato]</strong>.');
    }
    if (!/<ul\b/i.test(ad.specs) || !/<li\b/i.test(ad.specs)) {
      errors.push('ESPECIFICAÇÕES TÉCNICAS deve conter lista HTML <ul><li>...</li></ul>.');
    }
  } else if (placeholderFields.length === 0) {
    warnings.push('Anúncio marcado com "Pendência de revisão:" mas todos os campos estão preenchidos.');
  }

  return {
    sku: ad.sku,
    titleLength,
    pending: ad.pending,
    errors,
    warnings
  };
}

/**
 * Valida o texto completo de um grupo contra uma lista opcional de SKUs esperados na ordem.
 */
function validarGrupoTexto(text, expectedSkus = null) {
  let ads;
  try {
    ads = parseGrupoTexto(text);
  } catch (error) {
    return {
      ok: false,
      structureError: error.message,
      ads: [],
      results: [],
      errors: [error.message],
      warnings: []
    };
  }

  if (Array.isArray(expectedSkus)) {
    const actual = ads.map(ad => ad.sku);
    const mismatch = expectedSkus.findIndex((sku, index) => sku !== actual[index]);
    if (mismatch !== -1 || actual.length > expectedSkus.length) {
      const index = mismatch === -1 ? expectedSkus.length : mismatch;
      const structureError = expectedSkus[index]
        ? `SKU esperado: ${expectedSkus[index]}. Encontrado: ${actual[index] || 'nenhum'}.`
        : `SKU extra: ${actual[index]}.`;
      return {
        ok: false,
        structureError,
        ads,
        results: [],
        errors: [structureError],
        warnings: []
      };
    }
  }

  const results = ads.map(validarAnuncio);
  const errors = results.flatMap(r => r.errors.map(msg => `SKU ${r.sku}: ${msg}`));
  const warnings = results.flatMap(r => r.warnings.map(msg => `SKU ${r.sku}: ${msg}`));

  return {
    ok: errors.length === 0,
    structureError: null,
    ads,
    results,
    errors,
    warnings
  };
}

function resolveExpectedSkus(groupPath, pedidoPath) {
  if (!pedidoPath) return null;
  const pedido = JSON.parse(fs.readFileSync(pedidoPath, 'utf8'));
  const fileName = path.basename(groupPath).replace(/\.tmp$/i, '');
  const group = (pedido.groups || []).find(g => g.file === fileName);
  return group ? group.records.map(r => r.sku) : null;
}

if (require.main === module) {
  const [, , groupPath, pedidoPath] = process.argv;
  if (!groupPath) {
    console.error('Uso: node validador-anuncio.cjs <caminho-grupo.txt> [caminho-pedido.json]');
    process.exit(1);
  }
  const text = fs.readFileSync(groupPath, 'utf8');
  const expectedSkus = resolveExpectedSkus(groupPath, pedidoPath);
  const report = validarGrupoTexto(text, expectedSkus);

  if (report.structureError) {
    console.error('ERRO DE ESTRUTURA:', report.structureError);
    process.exit(1);
  }

  for (const r of report.results) {
    const status = r.errors.length ? 'ERRO' : r.pending ? 'PENDENTE' : 'OK';
    console.log(`SKU ${r.sku} [${status}] | Título: ${r.titleLength}/${TITLE_LIMIT} chars`);
    for (const err of r.errors) console.log('  [ERRO]', err);
    for (const warn of r.warnings) console.log('  [AVISO]', warn);
  }

  if (!report.ok) {
    process.exitCode = 1;
  }
}

module.exports = {
  TITLE_LIMIT,
  parseGrupoTexto,
  validarAnuncio,
  validarGrupoTexto
};
