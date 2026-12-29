using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;
using Microsoft.Win32;

namespace FotosPorSkuUpdater
{
    internal static class InstallerProgram
    {
        private const string HostName = "com.syma.fotos_por_sku.updater";
        private const string DefaultVersionUrl = "https://raw.githubusercontent.com/TascaXD/PROJETOS/main/fotos-por-sku/versao.json";

        private static readonly string[] RegistryPaths = new[]
        {
            @"Software\Google\Chrome\NativeMessagingHosts\" + HostName,
            @"Software\Microsoft\Edge\NativeMessagingHosts\" + HostName,
            @"Software\Opera Software\Opera Stable\NativeMessagingHosts\" + HostName,
            @"Software\Opera Software\Opera GX Stable\NativeMessagingHosts\" + HostName,
            @"Software\BraveSoftware\Brave-Browser\NativeMessagingHosts\" + HostName
        };

        private static readonly Regex ExtIdRegex = new Regex("^[a-p]{32}$", RegexOptions.Compiled);
        private static readonly JavaScriptSerializer Json = new JavaScriptSerializer();

        private static int Main(string[] args)
        {
            bool interactive = args.Length == 0;
            try
            {
                Console.OutputEncoding = Encoding.UTF8;
            }
            catch
            {
            }

            Console.WriteLine("========================================================");
            Console.WriteLine(" Instalador do Atualizador - Fotos por SKU");
            Console.WriteLine(" (Rode apenas UMA vez em cada PC, sem precisar de admin)");
            Console.WriteLine("========================================================");
            Console.WriteLine();

            int exitCode = 1;
            try
            {
                exitCode = Run(args, out interactive);
            }
            catch (Exception ex)
            {
                Console.WriteLine();
                Console.WriteLine("[ERRO] " + ex.Message);
                exitCode = 1;
            }

            if (interactive)
            {
                Console.WriteLine();
                Console.Write("Pressione ENTER para fechar...");
                Console.ReadLine();
            }
            return exitCode;
        }

        private static int Run(string[] args, out bool interactive)
        {
            string extId = "";
            string extDirArg = "";
            bool noPause = false;

            for (int i = 0; i < args.Length; i++)
            {
                string a = args[i];
                if (a == "--id" && i + 1 < args.Length)
                    extId = args[++i].Trim().ToLowerInvariant();
                else if (a == "--ext-dir" && i + 1 < args.Length)
                    extDirArg = args[++i].Trim().Trim('"');
                else if (a == "--no-pause")
                    noPause = true;
            }

            interactive = !noPause && string.IsNullOrEmpty(extId);

            string updaterDir = AppDomain.CurrentDomain.BaseDirectory.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
            string defaultExtDir = Path.GetFullPath(Path.Combine(updaterDir, "..", "extensao"));
            string extDir;

            if (!string.IsNullOrEmpty(extDirArg))
            {
                extDir = Path.GetFullPath(extDirArg);
            }
            else if (File.Exists(Path.Combine(defaultExtDir, "manifest.json")))
            {
                extDir = defaultExtDir;
                Console.WriteLine("Pasta da extensao detectada automaticamente:");
                Console.WriteLine("  " + extDir);
            }
            else
            {
                Console.Write("Cole o caminho da pasta extensao: ");
                string raw = (Console.ReadLine() ?? "").Trim().Trim('"');
                extDir = Path.GetFullPath(raw);
            }

            if (!File.Exists(Path.Combine(extDir, "manifest.json")))
            {
                Console.WriteLine();
                Console.WriteLine("[ERRO] Nao encontrei manifest.json em:");
                Console.WriteLine("  " + extDir);
                return 1;
            }

            if (string.IsNullOrEmpty(extId))
            {
                Console.WriteLine();
                Console.WriteLine("Abra o gerenciador de extensoes do navegador:");
                Console.WriteLine("  Chrome: chrome://extensions");
                Console.WriteLine("  Edge:   edge://extensions");
                Console.WriteLine("  Opera:  opera://extensions");
                Console.WriteLine("Copie o ID da extensao \"Fotos por SKU\" (32 letras minusculas).");
                Console.WriteLine();
                Console.Write("Cole o ID da extensao aqui: ");
                extId = (Console.ReadLine() ?? "").Trim().ToLowerInvariant();
            }

            if (!ExtIdRegex.IsMatch(extId))
            {
                Console.WriteLine();
                Console.WriteLine("[ERRO] ID invalido. Ele deve ter exatamente 32 letras minusculas (de a ate p).");
                return 1;
            }

            string hostExe = Path.GetFullPath(Path.Combine(updaterDir, "host.exe"));
            if (!File.Exists(hostExe))
            {
                Console.WriteLine();
                Console.WriteLine("[ERRO] Arquivo nao encontrado: " + hostExe);
                return 1;
            }

            string configPath = Path.Combine(updaterDir, "config.json");
            var configObj = new Dictionary<string, object>
            {
                { "extensionDir", extDir },
                { "manifestUrl", DefaultVersionUrl }
            };
            File.WriteAllText(configPath, Json.Serialize(configObj) + Environment.NewLine, new UTF8Encoding(false));

            string nmManifestPath = Path.Combine(updaterDir, HostName + ".json");
            var nmObj = new Dictionary<string, object>
            {
                { "name", HostName },
                { "description", "Atualizador local da extensao Fotos por SKU" },
                { "path", hostExe },
                { "type", "stdio" },
                { "allowed_origins", new[] { "chrome-extension://" + extId + "/" } }
            };
            File.WriteAllText(nmManifestPath, Json.Serialize(nmObj) + Environment.NewLine, new UTF8Encoding(false));

            RegisterNativeHost(nmManifestPath);
            VerifyHostPing(hostExe);

            Console.WriteLine();
            Console.WriteLine("[OK] Atualizador instalado, registrado e testado com sucesso!");
            Console.WriteLine("Navegadores configurados: Chrome, Edge, Opera, Opera GX e Brave.");
            Console.WriteLine("Nao precisa de Python nem de admin neste PC.");
            Console.WriteLine("Nas proximas versoes, basta clicar em \"Atualizar agora\" dentro da extensao.");
            return 0;
        }

        private static void RegisterNativeHost(string manifestPath)
        {
            string fullPath = Path.GetFullPath(manifestPath);
            foreach (string regPath in RegistryPaths)
            {
                using (RegistryKey key = Registry.CurrentUser.CreateSubKey(regPath, true))
                {
                    if (key == null)
                        throw new InvalidOperationException("Falha ao abrir registro HKCU\\" + regPath);
                    key.SetValue("", fullPath, RegistryValueKind.String);
                    string stored = (key.GetValue("") ?? "").ToString();
                    if (!string.Equals(stored, fullPath, StringComparison.Ordinal))
                        throw new InvalidOperationException("Falha ao confirmar registro em HKCU\\" + regPath);
                }
            }
        }

        private static void VerifyHostPing(string hostExe)
        {
            byte[] payload = Encoding.UTF8.GetBytes("{\"action\":\"ping\"}");
            byte[] lenBytes = BitConverter.GetBytes(payload.Length);

            var psi = new ProcessStartInfo
            {
                FileName = hostExe,
                UseShellExecute = false,
                RedirectStandardInput = true,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                CreateNoWindow = true
            };

            using (Process proc = Process.Start(psi))
            {
                if (proc == null)
                    throw new InvalidOperationException("Nao foi possivel iniciar host.exe para o teste.");

                Stream stdin = proc.StandardInput.BaseStream;
                stdin.Write(lenBytes, 0, lenBytes.Length);
                stdin.Write(payload, 0, payload.Length);
                stdin.Flush();
                stdin.Close();

                Stream stdout = proc.StandardOutput.BaseStream;
                byte[] respLenBytes = new byte[4];
                int readHeader = ReadExact(stdout, respLenBytes, 4);
                if (readHeader != 4)
                    throw new InvalidOperationException("host.exe nao respondeu ao teste de comunicacao.");

                int respLen = BitConverter.ToInt32(respLenBytes, 0);
                byte[] respBytes = new byte[respLen];
                int readBody = ReadExact(stdout, respBytes, respLen);
                if (readBody != respLen)
                    throw new InvalidOperationException("Resposta incompleta de host.exe.");

                proc.WaitForExit(10000);
                var resp = Json.Deserialize<Dictionary<string, object>>(Encoding.UTF8.GetString(respBytes));
                object ok;
                if (resp == null || !resp.TryGetValue("ok", out ok) || !Convert.ToBoolean(ok))
                {
                    object err = "";
                    if (resp != null) resp.TryGetValue("error", out err);
                    throw new InvalidOperationException("Atualizador respondeu com erro: " + err);
                }
            }
        }

        private static int ReadExact(Stream stream, byte[] buffer, int count)
        {
            int offset = 0;
            while (offset < count)
            {
                int r = stream.Read(buffer, offset, count - offset);
                if (r == 0) break;
                offset += r;
            }
            return offset;
        }
    }
}
