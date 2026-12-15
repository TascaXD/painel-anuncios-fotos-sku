using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using System.Windows.Forms;
using Microsoft.VisualBasic;

internal static class DadosSiteApp
{
    [STAThread]
    public static int Main(string[] args)
    {
        bool verify = args.Length == 4 && args[1] == "--verificar";
        try
        {
            if (args.Length != 1 && !verify) throw new ArgumentException("Informe a pasta do Painel.");
            string source = Path.GetFullPath(args[0]);
            if (verify)
            {
                string[] verifiedFields = Load(source, args[2], args[3]);
                Console.WriteLine("SKU {0}: quatro campos validados, título com {1} caracteres.", args[2], verifiedFields[0].Length);
                return 0;
            }

            Application.EnableVisualStyles();
            string sku = Interaction.InputBox("Digite o SKU que o app deve pesquisar na tela Produtos.", "Preenchedor Dados SITE");
            if (sku.Length == 0) return 0;
            string group;
            using (var picker = new OpenFileDialog())
            {
                picker.Title = "Selecione o grupo do SKU no Painel de anúncios";
                picker.Filter = "TXT do grupo (grupo-*.txt)|grupo-*.txt";
                string lots = Path.Combine(source, "Lotes de anúncios");
                picker.InitialDirectory = Directory.Exists(lots) ? lots : source;
                if (picker.ShowDialog() != DialogResult.OK) return 0;
                group = picker.FileName;
            }

            string[] fields = Load(source, sku, group);
            string message = "SKU " + sku + "\n" + fields[0] +
                "\n\nO app vai pesquisar o SKU e preencher a aba Dados SITE para conferência." +
                "\nAo clicar em OK, volte à tela Produtos em até 12 segundos.";
            if (MessageBox.Show(message, "Preenchedor Dados SITE", MessageBoxButtons.OKCancel) != DialogResult.OK)
                return 0;

            PreencherDadosSite.Fill(sku, fields);
            MessageBox.Show("Quatro campos preenchidos e conferidos. Revise o formulário antes de gravar.", "SKU " + sku);
            return 0;
        }
        catch (Exception error)
        {
            if (verify) Console.Error.WriteLine(error.Message);
            else MessageBox.Show(error.Message, "Preenchedor Dados SITE", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            return 1;
        }
    }

    private static string[] Load(string folder, string sku, string group)
    {
        if (!Regex.IsMatch(sku, @"\A[0-9]+\z") || !File.Exists(group))
            throw new ArgumentException("Informe um SKU numérico e um TXT de grupo existente.");
        string script = Path.Combine(folder, "painel-dados-site.cjs");
        using (var parser = Process.Start(new ProcessStartInfo
        {
            FileName = "node.exe",
            Arguments = "\"" + script + "\" \"" + Path.GetFullPath(group) + "\" " + sku,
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
            var rows = output.Result.Split('\n').Select(row => Encoding.UTF8.GetString(Convert.FromBase64String(row))).ToArray();
            if (rows.Length != 5 || rows[0] != sku)
                throw new InvalidOperationException("Resposta inválida do validador.");
            return rows.Skip(1).ToArray();
        }
    }
}
