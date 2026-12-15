using System;
using System.Collections.Generic;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

public static class PreencherDadosSite
{
    private const uint GetText = 0x000D, GetTextLength = 0x000E, SetText = 0x000C;
    private const uint GetSelectedTab = 0x130B;
    private const int DadosSiteTab = 4;
    private const string Vendas = @"C:\Intersig\VENDAS.exe";

    [StructLayout(LayoutKind.Sequential)]
    private struct Rect { public int Left, Top, Right, Bottom; }
    private delegate bool EnumWindowsCallback(IntPtr window, IntPtr parameter);

    [DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] private static extern IntPtr GetParent(IntPtr window);
    [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")] private static extern bool IsWindowEnabled(IntPtr window);
    [DllImport("user32.dll")] private static extern bool GetWindowRect(IntPtr window, out Rect rect);
    [DllImport("user32.dll")] private static extern bool EnumChildWindows(IntPtr parent, EnumWindowsCallback callback, IntPtr parameter);
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr window, out uint processId);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetClassName(IntPtr window, StringBuilder text, int capacity);

    [DllImport("user32.dll", EntryPoint = "SendMessageTimeoutW", CharSet = CharSet.Unicode)]
    private static extern IntPtr ReadMessage(IntPtr window, uint message, IntPtr parameter, StringBuilder text, uint flags, uint timeout, out IntPtr result);
    [DllImport("user32.dll", EntryPoint = "SendMessageTimeoutW", CharSet = CharSet.Unicode)]
    private static extern IntPtr WriteMessage(IntPtr window, uint message, IntPtr parameter, string text, uint flags, uint timeout, out IntPtr result);

    private sealed class Control
    {
        public IntPtr Handle, Parent;
        public string Type;
        public Rect Bounds;
    }

    private sealed class Form
    {
        public IntPtr Window, Tabs, Sku;
        public List<Control> Fields;
    }

    private static long Query(IntPtr window, uint message)
    {
        IntPtr result;
        if (ReadMessage(window, message, IntPtr.Zero, null, 2, 500, out result) == IntPtr.Zero)
            throw new InvalidOperationException("Sem acesso ao controle do Vendas. Execute o preenchedor no mesmo nivel de permissao.");
        return result.ToInt64();
    }

    private static string Read(IntPtr window)
    {
        int capacity = checked((int)Query(window, GetTextLength) + 1);
        var value = new StringBuilder(capacity);
        IntPtr result;
        if (ReadMessage(window, GetText, new IntPtr(capacity), value, 2, 500, out result) == IntPtr.Zero)
            throw new InvalidOperationException("Nao foi possivel ler um campo do Vendas.");
        return value.ToString();
    }

    private static void Write(IntPtr window, string value)
    {
        IntPtr result;
        if (WriteMessage(window, SetText, IntPtr.Zero, value, 2, 500, out result) == IntPtr.Zero || result == IntPtr.Zero)
            throw new InvalidOperationException("O Vendas recusou o preenchimento de um campo.");
    }

    private static List<Control> VisibleControls(IntPtr window)
    {
        var controls = new List<Control>();
        EnumChildWindows(window, (handle, unused) =>
        {
            var name = new StringBuilder(128);
            Rect bounds;
            if (IsWindowVisible(handle) && GetWindowRect(handle, out bounds) && GetClassName(handle, name, name.Capacity) > 0)
                controls.Add(new Control { Handle = handle, Parent = GetParent(handle), Bounds = bounds, Type = name.ToString() });
            return true;
        }, IntPtr.Zero);
        return controls;
    }

    private static bool IsEdit(Control item)
    {
        return new[] { "TEdit", "TDBEdit", "TMaskEdit", "TDBMaskEdit", "Edit" }
            .Contains(item.Type, StringComparer.OrdinalIgnoreCase);
    }

    private static bool IsMemo(Control item)
    {
        return new[] { "TMemo", "TDBMemo", "TRichEdit", "TDBRichEdit" }.Contains(item.Type, StringComparer.OrdinalIgnoreCase) ||
            item.Type.StartsWith("RichEdit", StringComparison.OrdinalIgnoreCase);
    }

    private static Form Inspect(IntPtr window, string sku)
    {
        uint processId;
        GetWindowThreadProcessId(window, out processId);
        if (processId == 0) return null;
        using (var process = System.Diagnostics.Process.GetProcessById((int)processId))
        {
            if (!string.Equals(process.ProcessName, "VENDAS", StringComparison.OrdinalIgnoreCase)) return null;
            if (!string.Equals(process.MainModule.FileName, Vendas, StringComparison.OrdinalIgnoreCase))
                throw new InvalidOperationException("O executavel do Vendas nao esta no caminho esperado.");
        }

        var controls = VisibleControls(window);
        var tabs = controls.Where(item => item.Type == "TPageControl" || item.Type == "SysTabControl32").ToList();
        if (tabs.Count != 1 || Query(tabs[0].Handle, GetSelectedTab) != DadosSiteTab) return null;

        var edits = controls.Where(IsEdit).ToList();
        var skuFields = edits.Where(item => Read(item.Handle).Trim() == sku).ToList();
        if (skuFields.Count != 1) return null;
        var skuField = skuFields[0];
        var titles = edits.Where(item => item.Parent == skuField.Parent && item.Bounds.Left >= skuField.Bounds.Right &&
            Math.Abs(item.Bounds.Top - skuField.Bounds.Top) <= 8 && IsWindowEnabled(item.Handle)).ToList();
        var memos = controls.Where(item => item.Parent == skuField.Parent && IsMemo(item) &&
            item.Bounds.Top > skuField.Bounds.Bottom && IsWindowEnabled(item.Handle))
            .OrderBy(item => item.Bounds.Top).ToList();
        if (titles.Count != 1 || memos.Count != 3 || memos[1].Bounds.Top < memos[0].Bounds.Bottom ||
            memos[2].Bounds.Top < memos[1].Bounds.Bottom) return null;

        memos.Insert(0, titles[0]);
        return new Form { Window = window, Tabs = tabs[0].Handle, Sku = skuField.Handle, Fields = memos };
    }

    private static void RequireForm(Form form, string sku)
    {
        if (GetForegroundWindow() != form.Window || Query(form.Tabs, GetSelectedTab) != DadosSiteTab ||
            Read(form.Sku).Trim() != sku || form.Fields.Any(field => !IsWindowVisible(field.Handle) ||
                !IsWindowEnabled(field.Handle) || GetParent(field.Handle) != field.Parent))
            throw new InvalidOperationException("A janela, a aba ou o SKU mudou durante o preenchimento.");
    }

    public static void Fill(string sku, string[] values)
    {
        if (values == null || values.Length != 4 || values.Any(string.IsNullOrWhiteSpace))
            throw new ArgumentException("O preenchimento exige quatro campos validos.");
        var until = DateTime.UtcNow.AddSeconds(12);
        Form form = null;
        while (form == null && DateTime.UtcNow < until)
        {
            form = Inspect(GetForegroundWindow(), sku);
            if (form == null) Thread.Sleep(250);
        }
        if (form == null)
            throw new InvalidOperationException("Nao reconheci o SKU e os quatro campos na aba Dados SITE.");

        var before = form.Fields.Select(field => Read(field.Handle)).ToArray();
        int attempted = -1;
        try
        {
            for (var index = 0; index < values.Length; index++)
            {
                RequireForm(form, sku);
                var handle = form.Fields[index].Handle;
                if (Read(handle) != before[index]) throw new InvalidOperationException("Um dos campos mudou antes da escrita.");
                attempted = index;
                Write(handle, values[index]);
                if (Normalize(Read(handle)) != Normalize(values[index]))
                    throw new InvalidOperationException("A releitura do Vendas divergiu do texto desejado.");
            }
        }
        catch (Exception error)
        {
            if (attempted < 0) throw;
            try
            {
                RequireForm(form, sku);
                for (var index = attempted; index >= 0; index--)
                {
                    var handle = form.Fields[index].Handle;
                    var current = Read(handle);
                    if (index < attempted && current != before[index] && Normalize(current) != Normalize(values[index]))
                        throw new InvalidOperationException("Um campo foi alterado durante o preenchimento.");
                    if (current != before[index]) Write(handle, before[index]);
                    if (Read(handle) != before[index])
                        throw new InvalidOperationException("Nao foi possivel restaurar um campo.");
                }
            }
            catch (Exception restoreError)
            {
                throw new InvalidOperationException("Preenchimento interrompido. Confira o formulario antes de gravar. " +
                    error.Message + " " + restoreError.Message, error);
            }
            throw new InvalidOperationException("Preenchimento interrompido e campos restaurados. " + error.Message, error);
        }
    }

    private static string Normalize(string value)
    {
        return value.Replace("\r\n", "\n").Replace("\r", "\n");
    }
}
