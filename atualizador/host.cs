using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;

namespace FotosPorSkuUpdater
{
    internal static class HostProgram
    {
        private const string HostName = "com.syma.fotos_por_sku.updater";
        private const string DefaultVersionUrl = "https://raw.githubusercontent.com/TascaXD/PROJETOS/main/fotos-por-sku/versao.json";
        private const int MaxDownloadBytes = 50 * 1024 * 1024;
        private const int MaxRedirects = 5;
        private const int MaxMessageBytes = 1024 * 1024;

        private static readonly HashSet<string> AllowedHosts = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            "github.com",
            "raw.githubusercontent.com",
            "objects.githubusercontent.com",
            "release-assets.githubusercontent.com",
            "codeload.github.com"
        };

        private static readonly HashSet<string> ProtectedFiles = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            "catalogo-inicial.csv"
        };

        private static readonly Regex VersionRegex = new Regex(@"^\d+(?:\.\d+){1,3}$", RegexOptions.Compiled);
        private static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };

        private static int Main(string[] args)
        {
            try
            {
                ServicePointManager.SecurityProtocol = (SecurityProtocolType)3072 | (SecurityProtocolType)768 | SecurityProtocolType.Tls;
            }
            catch
            {
                // Mantem o protocolo padrao se o ambiente nao suportar TLS 1.2 explicito.
            }

            try
            {
                Dictionary<string, object> message = ReadNativeMessage();
                if (message == null)
                    return 0;

                Dictionary<string, object> response = HandleMessage(message);
                WriteNativeMessage(response);
                return 0;
            }
            catch (Exception ex)
            {
                try
                {
                    WriteNativeMessage(new Dictionary<string, object>
                    {
                        { "ok", false },
                        { "error", ex.Message }
                    });
                }
                catch
                {
                    // Ignora erro ao escrever resposta final.
                }
                return 0;
            }
        }

        private static Dictionary<string, object> ReadNativeMessage()
        {
            Stream stdin = Console.OpenStandardInput();
            byte[] lenBytes = ReadExact(stdin, 4, true);
            if (lenBytes == null)
                return null;
            int length = BitConverter.ToInt32(lenBytes, 0);
            if (length <= 0 || length > MaxMessageBytes)
                throw new InvalidOperationException("Mensagem invalida ou muito grande.");
            byte[] payload = ReadExact(stdin, length, false);
            string text = Encoding.UTF8.GetString(payload);
            return Json.Deserialize<Dictionary<string, object>>(text);
        }

        private static byte[] ReadExact(Stream stream, int count, bool allowEofAtStart)
        {
            byte[] buffer = new byte[count];
            int offset = 0;
            while (offset < count)
            {
                int read = stream.Read(buffer, offset, count - offset);
                if (read == 0)
                {
                    if (offset == 0 && allowEofAtStart)
                        return null;
                    throw new EndOfStreamException("Mensagem incompleta recebida do navegador.");
                }
                offset += read;
            }
            return buffer;
        }

        private static void WriteNativeMessage(Dictionary<string, object> message)
        {
            string jsonText = Json.Serialize(message);
            byte[] encoded = Encoding.UTF8.GetBytes(jsonText);
            byte[] lenBytes = BitConverter.GetBytes(encoded.Length);
            Stream stdout = Console.OpenStandardOutput();
            stdout.Write(lenBytes, 0, lenBytes.Length);
            stdout.Write(encoded, 0, encoded.Length);
            stdout.Flush();
        }

        private static Dictionary<string, object> HandleMessage(Dictionary<string, object> message)
        {
            if (message == null)
                return ErrorResponse("Comando invalido.");

            string action = GetString(message, "action").ToLowerInvariant();
            if (action == "ping")
            {
                try
                {
                    Dictionary<string, string> cfg = LoadConfig();
                    return new Dictionary<string, object>
                    {
                        { "ok", true },
                        { "installed", true },
                        { "extensionDir", cfg["extensionDir"] }
                    };
                }
                catch (Exception ex)
                {
                    return new Dictionary<string, object>
                    {
                        { "ok", false },
                        { "installed", false },
                        { "error", ex.Message }
                    };
                }
            }

            if (action == "update")
            {
                try
                {
                    return PerformUpdate();
                }
                catch (WebException ex)
                {
                    HttpWebResponse httpResp = ex.Response as HttpWebResponse;
                    if (httpResp != null)
                        return ErrorResponse("Falha ao baixar atualizacao (HTTP " + ((int)httpResp.StatusCode) + ").");
                    return ErrorResponse("Sem conexao com o GitHub para baixar a atualizacao.");
                }
                catch (Exception ex)
                {
                    return ErrorResponse(ex.Message);
                }
            }

            return ErrorResponse("Acao desconhecida: " + action);
        }

        private static Dictionary<string, object> ErrorResponse(string message)
        {
            return new Dictionary<string, object>
            {
                { "ok", false },
                { "error", message }
            };
        }

        private static string GetString(Dictionary<string, object> dict, string key)
        {
            object val;
            if (dict != null && dict.TryGetValue(key, out val) && val != null)
                return val.ToString().Trim();
            return "";
        }

        private static bool IsAllowedHttpsUrl(string url)
        {
            Uri uri;
            if (!Uri.TryCreate((url ?? "").Trim(), UriKind.Absolute, out uri))
                return false;
            return string.Equals(uri.Scheme, "https", StringComparison.OrdinalIgnoreCase)
                && !string.IsNullOrEmpty(uri.Host)
                && AllowedHosts.Contains(uri.Host);
        }

        private static byte[] DownloadBytes(string url)
        {
            string currentUrl = (url ?? "").Trim();
            for (int i = 0; i <= MaxRedirects; i++)
            {
                if (!IsAllowedHttpsUrl(currentUrl))
                    throw new InvalidOperationException(i == 0
                        ? "URL de atualizacao nao permitida. Use apenas HTTPS do GitHub."
                        : "Redirecionamento para dominio nao permitido.");

                HttpWebRequest req = (HttpWebRequest)WebRequest.Create(currentUrl);
                req.Method = "GET";
                req.AllowAutoRedirect = false;
                req.UserAgent = "FotosPorSKU-Updater/1.0";
                req.Headers["Cache-Control"] = "no-cache";
                req.Timeout = 20000;
                req.ReadWriteTimeout = 20000;

                using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                {
                    int status = (int)resp.StatusCode;
                    if (status == 301 || status == 302 || status == 303 || status == 307 || status == 308)
                    {
                        string location = resp.Headers["Location"];
                        if (string.IsNullOrEmpty(location))
                            throw new InvalidOperationException("Redirecionamento invalido ao baixar atualizacao.");
                        Uri nextUri = new Uri(new Uri(currentUrl), location);
                        currentUrl = nextUri.AbsoluteUri;
                        continue;
                    }

                    using (Stream stream = resp.GetResponseStream())
                    using (MemoryStream ms = new MemoryStream())
                    {
                        byte[] buf = new byte[65536];
                        int total = 0;
                        int read;
                        while ((read = stream.Read(buf, 0, buf.Length)) > 0)
                        {
                            total += read;
                            if (total > MaxDownloadBytes)
                                throw new InvalidOperationException("Arquivo de atualizacao excede o tamanho maximo permitido.");
                            ms.Write(buf, 0, read);
                        }
                        return ms.ToArray();
                    }
                }
            }
            throw new InvalidOperationException("Muitos redirecionamentos ao baixar atualizacao.");
        }

        private static string ValidateRelativePath(string rawName)
        {
            string normalized = (rawName ?? "").Replace('\\', '/').TrimStart('/');
            if (string.IsNullOrEmpty(normalized) || normalized.EndsWith("/"))
                return "";
            string[] parts = normalized.Split('/');
            foreach (string part in parts)
            {
                if (string.IsNullOrEmpty(part) || part == "." || part == "..")
                    throw new InvalidOperationException("Caminho inseguro no pacote: " + rawName);
            }
            if (parts[0].Contains(":"))
                throw new InvalidOperationException("Caminho absoluto invalido no pacote: " + rawName);
            return string.Join("/", parts);
        }

        private static Dictionary<string, byte[]> ExtractZipEntries(byte[] zipBytes)
        {
            var entries = new Dictionary<string, byte[]>(StringComparer.Ordinal);
            using (MemoryStream ms = new MemoryStream(zipBytes))
            using (ZipArchive archive = new ZipArchive(ms, ZipArchiveMode.Read))
            {
                var files = new List<Tuple<ZipArchiveEntry, string>>();
                foreach (ZipArchiveEntry entry in archive.Entries)
                {
                    if (string.IsNullOrEmpty(entry.Name) && entry.FullName.EndsWith("/"))
                        continue;
                    // Bloqueia links simbolicos UNIX no ZIP.
                    int unixMode = (entry.ExternalAttributes >> 16) & 0xF000;
                    if (unixMode == 0xA000)
                        throw new InvalidOperationException("Link simbolico nao permitido no pacote: " + entry.FullName);

                    string rel = ValidateRelativePath(entry.FullName);
                    if (string.IsNullOrEmpty(rel))
                        continue;
                    files.Add(Tuple.Create(entry, rel));
                }

                if (files.Count == 0)
                    throw new InvalidOperationException("O pacote ZIP esta vazio.");

                bool hasExtensaoPrefix = files.All(f => f.Item2.StartsWith("extensao/", StringComparison.OrdinalIgnoreCase));
                foreach (var pair in files)
                {
                    string target = hasExtensaoPrefix ? pair.Item2.Substring("extensao/".Length) : pair.Item2;
                    if (string.IsNullOrEmpty(target))
                        continue;
                    string fileName = Path.GetFileName(target);
                    if (ProtectedFiles.Contains(target) || ProtectedFiles.Contains(fileName))
                        continue;

                    using (Stream entryStream = pair.Item1.Open())
                    using (MemoryStream content = new MemoryStream())
                    {
                        entryStream.CopyTo(content);
                        entries[target] = content.ToArray();
                    }
                }
            }
            return entries;
        }

        private static string ValidateExtensionEntries(Dictionary<string, byte[]> entries)
        {
            byte[] manifestBytes;
            if (!entries.TryGetValue("manifest.json", out manifestBytes))
                throw new InvalidOperationException("O pacote nao contem manifest.json.");

            Dictionary<string, object> manifest;
            try
            {
                manifest = Json.Deserialize<Dictionary<string, object>>(Encoding.UTF8.GetString(manifestBytes));
            }
            catch
            {
                throw new InvalidOperationException("manifest.json invalido no pacote.");
            }

            object mv;
            if (manifest == null || !manifest.TryGetValue("manifest_version", out mv) || Convert.ToInt32(mv) != 3)
                throw new InvalidOperationException("Apenas extensoes Manifest V3 sao suportadas.");

            string version = GetString(manifest, "version");
            if (!VersionRegex.IsMatch(version))
                throw new InvalidOperationException("Versao invalida no manifest.json do pacote.");
            return version;
        }

        private static int[] ParseVersion(string value)
        {
            string[] parts = (value ?? "0.0.0").Trim().Split('.');
            int[] nums = new int[parts.Length];
            for (int i = 0; i < parts.Length; i++)
                nums[i] = int.Parse(parts[i]);
            return nums;
        }

        private static int CompareVersions(string left, string right)
        {
            int[] a = ParseVersion(left);
            int[] b = ParseVersion(right);
            int max = Math.Max(a.Length, b.Length);
            for (int i = 0; i < max; i++)
            {
                int va = i < a.Length ? a[i] : 0;
                int vb = i < b.Length ? b[i] : 0;
                if (va != vb) return va.CompareTo(vb);
            }
            return 0;
        }

        private static int ApplyUpdateAtomic(string extensionDir, Dictionary<string, byte[]> entries)
        {
            string root = Path.GetFullPath(extensionDir).TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
            if (!Directory.Exists(root))
                throw new InvalidOperationException("Pasta da extensao nao encontrada: " + root);

            string backupDir = Path.Combine(Path.GetTempPath(), "fotos-sku-backup-" + Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(backupDir);
            var created = new List<string>();
            var backedUp = new List<Tuple<string, string>>();
            string rootPrefix = root + Path.DirectorySeparatorChar;

            try
            {
                foreach (var kv in entries)
                {
                    string relPath = kv.Key.Replace('/', Path.DirectorySeparatorChar);
                    if (ProtectedFiles.Contains(Path.GetFileName(relPath)))
                        continue;

                    string target = Path.GetFullPath(Path.Combine(root, relPath));
                    if (!target.StartsWith(rootPrefix, StringComparison.OrdinalIgnoreCase))
                        throw new InvalidOperationException("Destino fora da pasta da extensao: " + kv.Key);

                    string parent = Path.GetDirectoryName(target);
                    if (!string.IsNullOrEmpty(parent) && !Directory.Exists(parent))
                        Directory.CreateDirectory(parent);

                    if (File.Exists(target))
                    {
                        string backupFile = Path.Combine(backupDir, relPath);
                        string backupParent = Path.GetDirectoryName(backupFile);
                        if (!string.IsNullOrEmpty(backupParent) && !Directory.Exists(backupParent))
                            Directory.CreateDirectory(backupParent);
                        File.Copy(target, backupFile, true);
                        backedUp.Add(Tuple.Create(target, backupFile));
                    }
                    else
                    {
                        created.Add(target);
                    }

                    File.WriteAllBytes(target, kv.Value);
                }
                return entries.Count;
            }
            catch
            {
                foreach (var pair in backedUp)
                {
                    try { File.Copy(pair.Item2, pair.Item1, true); } catch { }
                }
                foreach (string createdFile in created)
                {
                    try { if (File.Exists(createdFile)) File.Delete(createdFile); } catch { }
                }
                throw;
            }
            finally
            {
                try { if (Directory.Exists(backupDir)) Directory.Delete(backupDir, true); } catch { }
            }
        }

        private static Dictionary<string, string> LoadConfig()
        {
            string baseDir = AppDomain.CurrentDomain.BaseDirectory;
            string configPath = Path.Combine(baseDir, "config.json");
            if (!File.Exists(configPath))
                throw new InvalidOperationException("Configuracao do atualizador nao encontrada. Execute instalar-atualizador.exe.");

            var data = Json.Deserialize<Dictionary<string, object>>(File.ReadAllText(configPath, Encoding.UTF8));
            string extensionDir = GetString(data, "extensionDir");
            if (string.IsNullOrEmpty(extensionDir))
                throw new InvalidOperationException("Caminho da pasta da extensao nao configurado.");

            string manifestUrl = GetString(data, "manifestUrl");
            if (string.IsNullOrEmpty(manifestUrl))
                manifestUrl = DefaultVersionUrl;
            if (!IsAllowedHttpsUrl(manifestUrl))
                throw new InvalidOperationException("manifestUrl invalido na configuracao.");

            return new Dictionary<string, string>
            {
                { "extensionDir", extensionDir },
                { "manifestUrl", manifestUrl }
            };
        }

        private static Dictionary<string, object> PerformUpdate()
        {
            Dictionary<string, string> cfg = LoadConfig();
            string extensionDir = Path.GetFullPath(cfg["extensionDir"]);
            string localManifestPath = Path.Combine(extensionDir, "manifest.json");
            if (!File.Exists(localManifestPath))
                throw new InvalidOperationException("manifest.json nao encontrado em " + extensionDir);

            var localManifest = Json.Deserialize<Dictionary<string, object>>(File.ReadAllText(localManifestPath, Encoding.UTF8));
            string localVersion = GetString(localManifest, "version");
            if (string.IsNullOrEmpty(localVersion))
                localVersion = "0.0.0";

            byte[] remoteBytes = DownloadBytes(cfg["manifestUrl"]);
            var remoteMeta = Json.Deserialize<Dictionary<string, object>>(Encoding.UTF8.GetString(remoteBytes));
            string remoteVersion = GetString(remoteMeta, "version");
            if (!VersionRegex.IsMatch(remoteVersion))
                throw new InvalidOperationException("Versao remota invalida em versao.json.");

            if (CompareVersions(remoteVersion, localVersion) <= 0)
            {
                return new Dictionary<string, object>
                {
                    { "ok", true },
                    { "updated", false },
                    { "version", localVersion },
                    { "message", "Voce ja esta na versao mais recente." }
                };
            }

            string downloadUrl = GetString(remoteMeta, "downloadUrl");
            if (string.IsNullOrEmpty(downloadUrl))
                throw new InvalidOperationException("versao.json nao informa o campo downloadUrl para baixar o pacote automaticamente.");
            if (!IsAllowedHttpsUrl(downloadUrl))
                throw new InvalidOperationException("downloadUrl invalido. Use apenas HTTPS do GitHub.");

            byte[] zipBytes = DownloadBytes(downloadUrl);
            var entries = ExtractZipEntries(zipBytes);
            string packageVersion = ValidateExtensionEntries(entries);
            if (CompareVersions(packageVersion, remoteVersion) != 0)
                throw new InvalidOperationException("Versao do pacote (" + packageVersion + ") diverge de versao.json (" + remoteVersion + ").");

            int updatedCount = ApplyUpdateAtomic(extensionDir, entries);
            return new Dictionary<string, object>
            {
                { "ok", true },
                { "updated", true },
                { "version", packageVersion },
                { "updatedFiles", updatedCount },
                { "message", "Versao " + packageVersion + " instalada (" + updatedCount + " arquivos atualizados)." }
            };
        }
    }
}
