using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Security.Principal;
using System.Text;
using System.Text.RegularExpressions;
using System.Windows.Forms;
using System.Collections.Generic;
using System.Threading;

internal static class DadosSiteApp
{
    [STAThread]
    public static int Main(string[] args)
    {
        bool verify = (args.Length == 3 || args.Length == 4) && args[1] == "--verificar";
        bool audit = args.Length == 3 && args[1] == "--auditar";
        try
        {
            if (args.Length != 1 && !verify && !audit) throw new ArgumentException("Informe a pasta do Painel.");
            string source = Path.GetFullPath(args[0]);
            if (verify)
            {
                string[] verifiedFields = Load(source, args[2], args.Length == 4 ? args[3] : null);
                Console.WriteLine("SKU {0}: quatro campos validados, título com {1} caracteres.", args[2], verifiedFields[0].Length);
                return 0;
            }

            Application.EnableVisualStyles();
            using (var identity = WindowsIdentity.GetCurrent())
            {
                if (!new WindowsPrincipal(identity).IsInRole(WindowsBuiltInRole.Administrator))
                    throw new InvalidOperationException("O preenchedor abriu sem permissão de administrador. Abra de novo pelo atalho e confirme a solicitação do Windows.");
            }
            using (var gate = new Mutex(false, @"Local\SymaDadosSiteFila"))
            {
                try
                {
                    if (!gate.WaitOne(0)) throw new InvalidOperationException("Já existe um preenchidor aberto.");
                }
                catch (AbandonedMutexException) { /* O Windows transferiu a posse desta fila. */ }
                try { if (audit) AuditFile(args[2]); else Run(source); }
                finally { gate.ReleaseMutex(); }
            }
            return 0;
        }
        catch (Exception error)
        {
            if (audit) File.AppendAllText(args[2] + ".log", "Interrompido. " + error.Message + Environment.NewLine);
            else if (verify) Console.Error.WriteLine(error.Message);
            else MessageBox.Show(error.Message, "Preenchedor Dados SITE", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            return 1;
        }
    }

    private static void AuditFile(string file)
    {
        var rules = File.ReadAllLines(file, Encoding.UTF8).Where(line => line.Length != 0)
            .Select(line => line.Split('\t')).ToArray();
        if (rules.Length == 0 || rules.Any(rule => rule.Length != 4 ||
            !Regex.IsMatch(rule[0], @"\A[0-9]{1,64}\z") || !Regex.IsMatch(rule[1], @"\A[0-3]\z") ||
            rule[2].Length == 0))
            throw new ArgumentException("Cada regra exige SKU, índice do campo, padrão e substituição.");
        var patterns = rules.Select(rule => new Regex(rule[2], RegexOptions.IgnoreCase | RegexOptions.CultureInvariant,
            TimeSpan.FromSeconds(1))).ToArray();
        File.WriteAllText(file + ".log", "Aguardando a tela Produtos do Vendas." + Environment.NewLine);
        foreach (var sku in rules.Select(rule => rule[0]).Distinct())
        {
            var changes = new List<string>();
            string[] labels = { "Título", "Descrição curta", "Descrição longa", "Aplicação" };
            string status = PreencherDadosSite.Audit(sku, fields =>
            {
                for (int i = 0; i < rules.Length; i++)
                {
                    if (rules[i][0] != sku) continue;
                    int field = int.Parse(rules[i][1]);
                    string updated = patterns[i].Replace(fields[field], rules[i][3]);
                    if (updated == fields[field]) continue;
                    if (string.IsNullOrWhiteSpace(updated) || (field == 0 && updated.Length > 65))
                        throw new InvalidOperationException("A regra produziu um campo vazio ou título acima de 65 caracteres.");
                    var matches = patterns[i].Matches(fields[field]).Cast<Match>()
                        .Select(match => match.Value.Trim()).Distinct();
                    foreach (var match in matches)
                        changes.Add(labels[field] + " [" + match + "] → [" + rules[i][3] + "]");
                    fields[field] = updated;
                }
                return fields;
            });
            File.AppendAllText(file + ".log", sku + " " + (changes.Count == 0 ?
                "Sem ocorrência das regras nos campos atuais." :
                status + Environment.NewLine + string.Join(Environment.NewLine, changes)) +
                Environment.NewLine);
        }
    }

    internal static string[] ParseSkus(string input)
    {
        var skus = Regex.Split(input.Trim(), @"[\s,;]+").Select(item => item.TrimEnd('\\'))
            .Where(item => item.Length > 0).Distinct().ToArray();
        if (skus.Length == 0 || skus.Any(item => !Regex.IsMatch(item, @"\A[0-9]+\z")))
            throw new ArgumentException("Cole apenas os códigos numéricos dos produtos.");
        return skus;
    }

    private static void Run(string source)
    {
        string[] skus;
        bool save;
        string batchId = null;
        using (var dialog = new Form { Text = "Dados SITE · INTERSIG", Width = 510, Height = 420,
            StartPosition = FormStartPosition.CenterScreen, FormBorderStyle = FormBorderStyle.FixedDialog,
            MaximizeBox = false })
        {
            var input = new TextBox { Multiline = true, ScrollBars = ScrollBars.Vertical };
            input.SetBounds(16, 96, 460, 218);
            var panel = new Button { Text = "Buscar fila do Painel de anúncios", DialogResult = DialogResult.OK };
            panel.SetBounds(16, 12, 460, 38);
            var preview = new Button { Text = "Preencher sem gravar", DialogResult = DialogResult.No };
            preview.SetBounds(16, 330, 210, 34);
            var batch = new Button { Text = "Revisar fila de gravação", DialogResult = DialogResult.Yes };
            batch.SetBounds(236, 330, 240, 34);
            dialog.Controls.AddRange(new Control[] { panel, input, preview, batch,
                new Label { Text = "Ou cole os SKUs abaixo. A prévia aceita um SKU.", Left = 16, Top = 66, AutoSize = true } });
            var choice = dialog.ShowDialog();
            if (choice == DialogResult.OK)
            {
                var list = Panel(source, "listar");
                batchId = list[0];
                if (list.Length == 1) throw new InvalidOperationException("O painel está sem SKUs liberados para gravação.");
                skus = ParseSkus(string.Join("\n", list.Skip(1)));
                save = true;
            }
            else
            {
                if (choice != DialogResult.Yes && choice != DialogResult.No) return;
                save = choice == DialogResult.Yes;
                skus = ParseSkus(input.Text);
            }
            if (!save && skus.Length != 1) throw new ArgumentException("Selecione um SKU para a prévia.");
        }

        var ready = new Dictionary<string, string[]>();
        var hashes = new Dictionary<string, string>();
        var lines = new List<string>();
        foreach (var sku in skus)
        {
            try
            {
                if (batchId == null) ready.Add(sku, Load(source, sku, null));
                else
                {
                    var item = Panel(source, "ler", batchId, sku);
                    if (item[0] == "pular") continue;
                    hashes.Add(sku, item[0]);
                    ready.Add(sku, item.Skip(1).ToArray());
                }
            }
            catch (InvalidOperationException error) { lines.Add(sku + " · Pulado · " + error.Message); }
        }
        if (!save)
        {
            if (ready.Count == 0) throw new InvalidOperationException(lines[0]);
            var fields = ready[skus[0]];
            if (MessageBox.Show(fields[0] + "\nVolte à tela Produtos em até 12 segundos.", "Prévia · " + skus[0],
                MessageBoxButtons.OKCancel) == DialogResult.OK)
                PreencherDadosSite.Fill(skus[0], fields);
            return;
        }
        var queue = skus.Where(ready.ContainsKey).ToArray();
        using (var review = new Form { Text = "Revisar fila · Dados SITE", Width = 720, Height = 490,
            StartPosition = FormStartPosition.CenterScreen })
        {
            var list = new TextBox { Multiline = true, ReadOnly = true, Dock = DockStyle.Fill,
                ScrollBars = ScrollBars.Vertical, Lines = queue.Select(s => s + " · " + ready[s][0]).Concat(lines).ToArray() };
            var start = new Button { Dock = DockStyle.Bottom, Height = 44, Enabled = queue.Length > 0,
                Text = "Gravar e conferir " + queue.Length + " produto(s)", DialogResult = DialogResult.OK };
            review.Controls.Add(list);
            review.Controls.Add(start);
            review.Controls.Add(new Label { Dock = DockStyle.Top, Height = 64,
                Text = "A gravação substitui título, descrições e especificações. Confira os SKUs abaixo.\r\n" +
                "Após iniciar, volte à tela Produtos em até 12 segundos e deixe o Vendas em primeiro plano.\r\n" +
                "Para interromper, mantenha Esc pressionado até a pausa." });
            if (review.ShowDialog() != DialogResult.OK) return;
        }
        string folder = Directory.CreateDirectory(Path.Combine(source, "Lotes de anúncios", "Conferência INTERSIG")).FullName;
        string report = Path.Combine(folder, DateTime.Now.ToString("yyyyMMdd-HHmmss-fff") + ".txt");
        File.WriteAllLines(report, lines, Encoding.UTF8);
        RunQueue(queue, sku =>
        {
            if (batchId == null) return PreencherDadosSite.Fill(sku, ready[sku], true);
            var item = Panel(source, "ler", batchId, sku);
            if (item[0] == "pular") return "Fora da fila do painel";
            if (item[0] != hashes[sku]) throw new InvalidOperationException("Texto alterado após a revisão da fila.");
            var result = PreencherDadosSite.Fill(sku, ready[sku], true);
            try { Panel(source, "concluir", batchId, sku, hashes[sku]); }
            catch (Exception error) { throw new InvalidOperationException(result + " no Vendas. Falha na sincronização: " + error.Message); }
            return result;
        },
            entry => File.AppendAllText(report, entry + Environment.NewLine, Encoding.UTF8));
        Process.Start(new ProcessStartInfo(report) { UseShellExecute = true });
    }

    internal static void RunQueue(string[] queue, Func<string, string> fill, Action<string> log)
    {
        for (int i = 0; i < queue.Length; i++)
        {
            string sku = queue[i];
            log(sku + " · Iniciado");
            string result;
            try { result = fill(sku); }
            catch (Exception error)
            {
                log(sku + " · Fila pausada · " + error.Message);
                foreach (var remaining in queue.Skip(i + 1)) log(remaining + " · Aguardando");
                return;
            }
            log(sku + " · " + result);
        }
    }

    private static string[] Load(string folder, string sku, string group)
    {
        if (!Regex.IsMatch(sku, @"\A[0-9]+\z"))
            throw new ArgumentException("Informe um SKU numérico.");
        string script = Path.Combine(folder, "painel-dados-site.cjs");
        string arguments = "\"" + script + "\" " + sku;
        if (group != null)
        {
            if (!File.Exists(group)) throw new ArgumentException("O grupo informado não existe.");
            arguments = "\"" + script + "\" \"" + Path.GetFullPath(group) + "\" " + sku;
        }
        var rows = Node(arguments);
        if (rows.Length != 5 || rows[0] != sku)
            throw new InvalidOperationException("Resposta inválida do validador.");
        return rows.Skip(1).ToArray();
    }

    private static string[] Panel(string folder, params string[] args)
    {
        if (args.Any(arg => !Regex.IsMatch(arg, @"\A[a-z0-9-]+\z")))
            throw new InvalidOperationException("Identificação inválida da fila.");
        return Node("\"" + Path.Combine(folder, "fila-intersig.cjs") + "\" " + string.Join(" ", args));
    }

    private static string[] Node(string arguments)
    {
        using (var parser = Process.Start(new ProcessStartInfo
        {
            FileName = "node.exe",
            Arguments = arguments,
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            StandardErrorEncoding = Encoding.UTF8
        }))
        {
            var output = parser.StandardOutput.ReadToEndAsync();
            var error = parser.StandardError.ReadToEndAsync();
            if (!parser.WaitForExit(10000))
            {
                parser.Kill();
                throw new InvalidOperationException("O validador do Painel não respondeu a tempo.");
            }
            if (parser.ExitCode != 0)
                throw new InvalidOperationException(error.Result.Trim());
            return output.Result.Split('\n').Select(row => Encoding.UTF8.GetString(Convert.FromBase64String(row))).ToArray();
        }
    }
}
