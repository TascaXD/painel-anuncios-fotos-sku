using System;
using System.Collections.Generic;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

public static class PreencherDadosSite
{
    private const uint GetText = 0x000D, GetTextLength = 0x000E, SetText = 0x000C;
    private const uint GetSelectedTab = 0x130B, SelectTabWithFocus = 0x1330;
    private const uint FindComboItem = 0x0158, GetComboSelection = 0x0147, SetComboSelection = 0x014E;
    private const uint Command = 0x0111, Character = 0x0102;
    private const uint LeftDown = 0x0201, LeftUp = 0x0202, LeftDoubleClick = 0x0203;
    private const uint MdiActivate = 0x0222, MenuByPosition = 0x0400;
    private const int RestoreWindow = 9;
    private const int DadosSiteTab = 4;
    private const uint ControlTimeout = 30000;
    private const uint QueryLimitedProcessInformation = 0x1000;
    private const string Vendas = @"C:\Intersig\VENDAS.exe";

    [StructLayout(LayoutKind.Sequential)]
    private struct Rect { public int Left, Top, Right, Bottom; }
    private delegate bool EnumWindowsCallback(IntPtr window, IntPtr parameter);

    [DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] private static extern bool SetForegroundWindow(IntPtr window);
    [DllImport("user32.dll")] private static extern bool IsIconic(IntPtr window);
    [DllImport("user32.dll")] private static extern bool ShowWindow(IntPtr window, int command);
    [DllImport("user32.dll")] private static extern IntPtr GetMenu(IntPtr window);
    [DllImport("user32.dll")] private static extern IntPtr GetSubMenu(IntPtr menu, int position);
    [DllImport("user32.dll")] private static extern int GetMenuItemCount(IntPtr menu);
    [DllImport("user32.dll")] private static extern uint GetMenuItemID(IntPtr menu, int position);
    [DllImport("user32.dll")] private static extern uint GetMenuState(IntPtr menu, uint position, uint flags);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetMenuString(IntPtr menu, uint position, StringBuilder text, int capacity, uint flags);
    [DllImport("user32.dll")] private static extern bool EnumWindows(EnumWindowsCallback callback, IntPtr parameter);
    [DllImport("user32.dll")] private static extern short GetAsyncKeyState(int key);
    [DllImport("user32.dll")] private static extern IntPtr GetParent(IntPtr window);
    [DllImport("user32.dll")] private static extern int GetDlgCtrlID(IntPtr window);
    [DllImport("user32.dll")] private static extern bool PostMessage(IntPtr window, uint message, IntPtr parameter, IntPtr data);
    [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")] private static extern bool IsWindowEnabled(IntPtr window);
    [DllImport("user32.dll")] private static extern bool GetWindowRect(IntPtr window, out Rect rect);
    [DllImport("user32.dll")] private static extern bool EnumChildWindows(IntPtr parent, EnumWindowsCallback callback, IntPtr parameter);
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr window, out uint processId);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetClassName(IntPtr window, StringBuilder text, int capacity);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetWindowText(IntPtr window, StringBuilder text, int capacity);
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern IntPtr OpenProcess(uint access, bool inherit, uint processId);
    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    private static extern bool QueryFullProcessImageName(IntPtr process, uint flags, StringBuilder path, ref int length);
    [DllImport("kernel32.dll")]
    private static extern bool CloseHandle(IntPtr handle);

    [DllImport("user32.dll", EntryPoint = "SendMessageTimeoutW", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern IntPtr ReadMessage(IntPtr window, uint message, IntPtr parameter, StringBuilder text, uint flags, uint timeout, out IntPtr result);
    [DllImport("user32.dll", EntryPoint = "SendMessageTimeoutW", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern IntPtr WriteMessage(IntPtr window, uint message, IntPtr parameter, string text, uint flags, uint timeout, out IntPtr result);
    [DllImport("user32.dll", EntryPoint = "SendMessageTimeoutW", SetLastError = true)]
    private static extern IntPtr SendMessage(IntPtr window, uint message, IntPtr parameter, IntPtr data, uint flags, uint timeout, out IntPtr result);

    private sealed class Control
    {
        public IntPtr Handle, Parent;
        public string Type;
        public Rect Bounds;
    }

    private sealed class Form
    {
        public IntPtr Window, Tabs, Sku;
        public string SiteSku;
        public List<Control> Fields;
    }

    private static InvalidOperationException WindowsError(string operation)
    {
        int code = Marshal.GetLastWin32Error();
        string detail = code == 0 ? "sem código retornado pelo Windows" :
            "erro " + code + ": " + new System.ComponentModel.Win32Exception(code).Message;
        return new InvalidOperationException(operation + " (" + detail + ").");
    }

    private static long Send(IntPtr window, uint message, int parameter, IntPtr data)
    {
        IntPtr result;
        string step = message == Character ? "pesquisar o SKU" :
            message == SelectTabWithFocus ? "abrir a aba do cadastro" : "selecionar o filtro";
        if (SendMessage(window, message, new IntPtr(parameter), data, 2, ControlTimeout, out result) == IntPtr.Zero)
            throw WindowsError("Falha ao " + step);
        return result.ToInt64();
    }

    private static long Query(IntPtr window, uint message)
    {
        IntPtr result;
        if (ReadMessage(window, message, IntPtr.Zero, null, 2, ControlTimeout, out result) == IntPtr.Zero)
            throw WindowsError("Falha ao consultar um controle do Vendas");
        return result.ToInt64();
    }

    private static string Read(IntPtr window)
    {
        int capacity = checked((int)Query(window, GetTextLength) + 1);
        var value = new StringBuilder(capacity);
        IntPtr result;
        if (ReadMessage(window, GetText, new IntPtr(capacity), value, 2, ControlTimeout, out result) == IntPtr.Zero)
            throw WindowsError("Falha ao ler um campo do Vendas");
        return value.ToString();
    }

    private static void Write(IntPtr window, string value)
    {
        IntPtr result;
        if (WriteMessage(window, SetText, IntPtr.Zero, value, 2, ControlTimeout, out result) == IntPtr.Zero)
            throw WindowsError("Falha ao preencher um campo do Vendas");
        if (result == IntPtr.Zero)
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

    private static string ClassName(IntPtr window)
    {
        var text = new StringBuilder(128);
        GetClassName(window, text, text.Capacity);
        return text.ToString();
    }

    private static string Caption(IntPtr window)
    {
        var text = new StringBuilder(256);
        GetWindowText(window, text, text.Capacity);
        return text.ToString();
    }

    private static uint VendasProcess(IntPtr window)
    {
        uint processId;
        GetWindowThreadProcessId(window, out processId);
        if (processId == 0) return 0;
        using (var process = System.Diagnostics.Process.GetProcessById((int)processId))
        {
            if (!string.Equals(process.ProcessName, "VENDAS", StringComparison.OrdinalIgnoreCase)) return 0;
        }
        if (!string.Equals(ProcessPath(processId), Vendas, StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException("O executável do Vendas não está no caminho esperado.");
        return processId;
    }

    internal static string ProcessPath(uint processId)
    {
        var process = OpenProcess(QueryLimitedProcessInformation, false, processId);
        if (process == IntPtr.Zero) throw WindowsError("Falha ao identificar o processo do Vendas");
        try
        {
            var path = new StringBuilder(32768);
            int length = path.Capacity;
            if (!QueryFullProcessImageName(process, 0, path, ref length))
                throw WindowsError("Falha ao consultar o caminho do Vendas");
            return path.ToString();
        }
        finally
        {
            CloseHandle(process);
        }
    }

    private static IntPtr WaitForWindow(Func<IntPtr, bool> matches, int seconds, string error)
    {
        var clock = System.Diagnostics.Stopwatch.StartNew();
        while (clock.Elapsed.TotalSeconds < seconds)
        {
            var window = GetForegroundWindow();
            if (window != IntPtr.Zero && matches(window)) return window;
            Thread.Sleep(200);
        }
        throw new InvalidOperationException(error);
    }

    private const uint GetComboCount = 0x0146;

    private static int ComboItem(IntPtr combo, string text)
    {
        IntPtr result;
        for (int attempt = 0; ; attempt++)
        {
            if (WriteMessage(combo, FindComboItem, new IntPtr(-1), text, 0, 5000, out result) != IntPtr.Zero)
                break;
            if (attempt >= 3 || !IsWindowVisible(combo) || GetForegroundWindow() != productsWindow)
                throw WindowsError("Falha ao conferir um filtro da tela Produtos");
            Thread.Sleep(500);
        }
        // O Vendas é 32 bits. CB_ERR pode chegar como 0x00000000FFFFFFFF.
        int index = unchecked((int)result.ToInt64());
        return index >= 0 && index < Query(combo, GetComboCount) ? index : -1;
    }

    private static Control SearchCombo(List<Control> combos, params string[] options)
    {
        var matches = combos.Where(item => options.Any(option => ComboItem(item.Handle, option) >= 0)).ToList();
        if (matches.Count != 1)
            throw new InvalidOperationException(string.Format(
                "Produtos — filtro {0}. Encontrei {1} listas compatíveis entre {2} listas visíveis.",
                options[0], matches.Count, combos.Count));
        return matches[0];
    }

    private static void SelectFilter(Control combo, params string[] options)
    {
        string option = options[0];
        int index = options.Select(text => ComboItem(combo.Handle, text))
            .Where(value => value >= 0).DefaultIfEmpty(-1).First();
        if (index < 0) throw new InvalidOperationException("Filtro indisponível: " + option);
        if (Query(combo.Handle, GetComboSelection) == index) return;
        if (!IsWindowEnabled(combo.Handle))
            throw new InvalidOperationException("O Vendas desabilitou o filtro " + option);
        if (Send(combo.Handle, SetComboSelection, index, IntPtr.Zero) != index)
            throw new InvalidOperationException("O Vendas recusou o filtro " + option);
        int selectionChanged = (1 << 16) | (GetDlgCtrlID(combo.Handle) & 0xffff);
        Send(combo.Parent, Command, selectionChanged, combo.Handle);
        if (Query(combo.Handle, GetComboSelection) != index)
            throw new InvalidOperationException("O Vendas mudou o filtro " + option);
    }

    private static Control SearchField(IEnumerable<Control> controls, Control mode)
    {
        // Orçamentos/Pedidos também é TEdit, mas fica depois do texto de pesquisa.
        int height = mode.Bounds.Bottom - mode.Bounds.Top;
        var matches = controls.Where(item => item.Type == "TEdit" &&
            item.Parent == mode.Parent && item.Bounds.Left >= mode.Bounds.Right &&
            item.Bounds.Left - mode.Bounds.Right <= height &&
            Math.Abs(item.Bounds.Top - mode.Bounds.Top) <= height / 3).ToList();
        if (matches.Count != 1)
            throw new InvalidOperationException("Texto para pesquisa: encontrei " + matches.Count +
                " campos junto a Tipo de pesquisa. Esperava um.");
        return matches[0];
    }

    private static IntPtr productsWindow;
    private static string productsDiagnostic;

    private static IntPtr ProductsControl(IntPtr window)
    {
        if (window == IntPtr.Zero || !IsWindowVisible(window) || !IsWindowEnabled(window))
            return IntPtr.Zero;
        var matches = VisibleControls(window).Where(item => item.Type == "TForm_Produtos" &&
            IsWindowEnabled(item.Handle)).ToArray();
        return matches.Length == 1 ? matches[0].Handle : IntPtr.Zero;
    }

    private static string MenuLabel(IntPtr menu, int position)
    {
        var text = new StringBuilder(256);
        GetMenuString(menu, (uint)position, text, text.Capacity, MenuByPosition);
        return text.ToString().Replace("&", "").Trim();
    }

    private static string OpenProductsFromMenu(IntPtr menuWindow)
    {
        var mainMenu = GetMenu(menuWindow);
        if (mainMenu == IntPtr.Zero) return "menu principal indisponível";
        var cadastroMenu = IntPtr.Zero;
        int mainCount = GetMenuItemCount(mainMenu);
        for (int i = 0; i < mainCount; i++)
        {
            if (string.Equals(MenuLabel(mainMenu, i), "Cadastro", StringComparison.OrdinalIgnoreCase))
            {
                cadastroMenu = GetSubMenu(mainMenu, i);
                break;
            }
        }
        if (cadastroMenu == IntPtr.Zero) return "menu Cadastro indisponível";
        int cadastroCount = GetMenuItemCount(cadastroMenu);
        for (int i = 0; i < cadastroCount; i++)
        {
            var sub = GetSubMenu(cadastroMenu, i);
            if (sub == IntPtr.Zero) continue;
            var labels = new List<string>();
            int subCount = GetMenuItemCount(sub);
            int targetId = -1;
            for (int j = 0; j < subCount; j++)
            {
                string label = MenuLabel(sub, j);
                labels.Add(label);
                if (string.Equals(label, "Cadastro...", StringComparison.OrdinalIgnoreCase) &&
                    (GetMenuState(sub, (uint)j, MenuByPosition) & 3) == 0)
                {
                    uint id = GetMenuItemID(sub, j);
                    if (id != 0xFFFFFFFF) targetId = unchecked((int)id);
                }
            }
            bool isProductsMenu =
                labels.Any(l => string.Equals(l, "Cadastro...", StringComparison.OrdinalIgnoreCase)) &&
                labels.Any(l => string.Equals(l, "Marcas...", StringComparison.OrdinalIgnoreCase)) &&
                labels.Any(l => string.Equals(l, "Subgrupos...", StringComparison.OrdinalIgnoreCase));
            if (!isProductsMenu) continue;
            if (targetId < 0) return "opção Cadastro... de Produtos desabilitada";
            if (!PostMessage(menuWindow, Command, new IntPtr(targetId), IntPtr.Zero))
                return "falha ao acionar menu Produtos";
            var clock = System.Diagnostics.Stopwatch.StartNew();
            while (clock.Elapsed.TotalSeconds < 6)
            {
                CheckStop();
                var products = ProductsControl(menuWindow);
                if (products != IntPtr.Zero)
                {
                    var parent = GetParent(products);
                    if (parent != IntPtr.Zero)
                        PostMessage(parent, MdiActivate, products, IntPtr.Zero);
                    Thread.Sleep(250);
                    return "aberto pelo menu Cadastro > Produtos";
                }
                Thread.Sleep(150);
            }
            return "comando de abertura enviado, mas TForm_Produtos não apareceu";
        }
        return "submenu Produtos não localizado em Cadastro";
    }

    private static void FocusProducts()
    {
        var windows = new List<IntPtr>();
        var menus = new List<IntPtr>();
        var diagnostic = new List<string>();
        EnumWindows((window, unused) =>
        {
            if (VendasProcess(window) != 0)
            {
                var visible = IsWindowVisible(window);
                var kind = ClassName(window);
                if (visible && ProductsControl(window) != IntPtr.Zero) windows.Add(window);
                if (kind == "TForm_Menu") menus.Add(window);
                if (visible)
                    diagnostic.Add(kind + " [" + Caption(window) + "] " +
                        string.Join(", ", VisibleControls(window).Select(c => c.Type).Distinct()));
            }
            return true;
        }, IntPtr.Zero);

        string autoOpenNote = "";
        if (windows.Count == 0 && menus.Count == 1)
        {
            var menuWindow = menus[0];
            if (IsIconic(menuWindow)) ShowWindow(menuWindow, RestoreWindow);
            if (GetForegroundWindow() != menuWindow) SetForegroundWindow(menuWindow);
            if (IsWindowVisible(menuWindow) && IsWindowEnabled(menuWindow))
            {
                autoOpenNote = " Tentativa automática: " + OpenProductsFromMenu(menuWindow) + ".";
                if (ProductsControl(menuWindow) != IntPtr.Zero) windows.Add(menuWindow);
            }
        }
        if (windows.Count == 1)
        {
            if (IsIconic(windows[0])) ShowWindow(windows[0], RestoreWindow);
            var products = ProductsControl(windows[0]);
            if (products != IntPtr.Zero)
            {
                var parent = GetParent(products);
                if (parent != IntPtr.Zero)
                    PostMessage(parent, MdiActivate, products, IntPtr.Zero);
            }
            if (GetForegroundWindow() != windows[0])
                SetForegroundWindow(windows[0]);
        }
        productsDiagnostic = string.Format("Janelas de Produtos encontradas: {0}. Janela em foco: {1}.{2} {3}",
            windows.Count, ClassName(GetForegroundWindow()), autoOpenNote, string.Join(" / ", diagnostic));
    }

    private static IntPtr OpenSku(string sku)
    {
        IntPtr products = IntPtr.Zero;
        uint owner = 0;
        if (productsWindow != IntPtr.Zero && GetForegroundWindow() != productsWindow)
            throw new InvalidOperationException("A tela Produtos perdeu o foco. Confira a janela do Vendas.");
        if (productsWindow == IntPtr.Zero) FocusProducts();
        var main = WaitForWindow(window =>
        {
            CheckStop();
            if (productsWindow != IntPtr.Zero && window != productsWindow) return false;
            owner = VendasProcess(window);
            if (owner == 0) return false;
            products = ProductsControl(window);
            return products != IntPtr.Zero;
        }, productsWindow == IntPtr.Zero ? 60 : 12,
            "O Preenchedor não encontrou a lista de Produtos em primeiro plano. " + productsDiagnostic);

        productsWindow = main;
        CheckStop();
        var controls = VisibleControls(products);
        var combos = controls.Where(item => item.Type == "TComboBox" || item.Type == "ComboBox").ToList();
        string[] codeOptions = { "CÓDIGO", "CODIGO" };
        string[] exactOptions = { "IGUAL A...", "IGUAL A", "IGUAL A…" };
        var by = SearchCombo(combos, codeOptions);
        SelectFilter(by, codeOptions);
        var mode = SearchCombo(combos, exactOptions);
        SelectFilter(mode, exactOptions);
        var search = SearchField(VisibleControls(products), mode);
        if (!IsWindowEnabled(search.Handle) || GetForegroundWindow() != main)
            throw new InvalidOperationException("Texto para pesquisa indisponível ou tela Produtos sem foco.");
        Write(search.Handle, sku);
        if (Read(search.Handle) != sku || GetForegroundWindow() != main)
            throw new InvalidOperationException("A pesquisa não ficou no SKU solicitado.");
        Send(search.Handle, Character, '\r', IntPtr.Zero);

        IntPtr product;
        try
        {
            product = OpenSearchResult(main, products, search, owner, sku, 8);
        }
        catch (TimeoutException)
        {
            // A grade pode estar atualizando quando recebe o primeiro clique.
            product = OpenSearchResult(main, products, search, owner, sku, 22);
        }
        var productControls = VisibleControls(product);
        var tabs = ProductTabs(productControls, product);
        if (Query(tabs, GetSelectedTab) != 0) Send(tabs, SelectTabWithFocus, 0, IntPtr.Zero);
        if (Query(tabs, GetSelectedTab) != 0) throw new InvalidOperationException("Não reconheci Dados principais.");
        var code = VisibleControls(product).Where(item => item.Type == "TJvValidateEdit")
            .OrderBy(item => item.Bounds.Top).ThenBy(item => item.Bounds.Left).FirstOrDefault();
        if (code == null || Read(code.Handle).Trim() != sku)
            throw new InvalidOperationException("O código do cadastro aberto é diferente do SKU pedido. Nenhum campo foi preenchido.");
        if (GetForegroundWindow() != product) throw new InvalidOperationException("O cadastro perdeu o foco.");
        Send(tabs, SelectTabWithFocus, DadosSiteTab, IntPtr.Zero);
        return product;
    }

    private static IntPtr OpenSearchResult(IntPtr main, IntPtr products, Control search, uint owner, string sku, int seconds)
    {
        Thread.Sleep(750);
        CheckStop();
        var foreground = GetForegroundWindow();
        if (ClassName(foreground) == "TCad_Produtos" && VendasProcess(foreground) == owner)
            return foreground;
        if (foreground != main || Read(search.Handle) != sku)
            throw new InvalidOperationException("A janela ou a pesquisa mudou antes de abrir o SKU " + sku + ".");
        var grids = VisibleControls(products).Where(item => item.Type == "TDBGrid" &&
            item.Bounds.Top > search.Bounds.Bottom && IsWindowEnabled(item.Handle))
            .OrderBy(item => item.Bounds.Top).ToList();
        if (grids.Count == 0 || GetForegroundWindow() != main)
            throw new InvalidOperationException("O Vendas não mostrou a grade de resultado da pesquisa.");

        var grid = grids[0];
        int rowY = (search.Bounds.Bottom - search.Bounds.Top) * 4 / 3;
        if (grid.Bounds.Bottom - grid.Bounds.Top <= rowY)
            throw new InvalidOperationException("A grade não tem espaço visível para um resultado.");
        var point = new IntPtr((rowY << 16) | 25);
        foreach (uint message in new[] { LeftDown, LeftUp, LeftDoubleClick, LeftUp })
        {
            if (!PostMessage(grid.Handle, message, new IntPtr(message == LeftUp ? 0 : 1), point))
                throw new InvalidOperationException("Não foi possível abrir o resultado da pesquisa.");
        }

        var clock = System.Diagnostics.Stopwatch.StartNew();
        while (clock.Elapsed.TotalSeconds < seconds)
        {
            CheckStop();
            foreground = GetForegroundWindow();
            if (ClassName(foreground) == "TCad_Produtos" && VendasProcess(foreground) == owner)
                return foreground;
            if (foreground != main)
                throw new InvalidOperationException("O Vendas mudou de janela ao abrir o SKU " + sku + ".");
            Thread.Sleep(200);
        }
        throw new TimeoutException("A pesquisa não abriu a ficha do SKU " + sku + ".");
    }

    private static IntPtr ProductTabs(List<Control> controls, IntPtr form)
    {
        var tabs = controls.Where(item => item.Parent == form && (item.Type == "TPageControl" ||
            item.Type == "SysTabControl32")).ToList();
        if (tabs.Count != 1) throw new InvalidOperationException("Não reconheci as abas do cadastro do produto.");
        return tabs[0].Handle;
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
        if (ClassName(window) != "TCad_Produtos" || VendasProcess(window) == 0) return null;
        var controls = VisibleControls(window);
        var tabs = ProductTabs(controls, window);
        if (Query(tabs, GetSelectedTab) != DadosSiteTab) return null;

        var edits = controls.Where(item => IsEdit(item) && ClassName(item.Parent) == "TTabSheet")
            .OrderBy(item => item.Bounds.Top).ThenBy(item => item.Bounds.Left).ToList();
        if (edits.Count != 2) return null;
        var skuField = edits[0];
        string siteSku = Read(skuField.Handle).Trim();
        if (siteSku.Length != 0 && siteSku != sku)
            throw new InvalidOperationException("O SKU do site diverge do código do produto.");
        var titles = edits.Where(item => item.Parent == skuField.Parent && item.Bounds.Left >= skuField.Bounds.Right &&
            Math.Abs(item.Bounds.Top - skuField.Bounds.Top) <= 8 && IsWindowEnabled(item.Handle)).ToList();
        var memos = controls.Where(item => item.Parent == skuField.Parent && IsMemo(item) &&
            item.Bounds.Top > skuField.Bounds.Bottom && IsWindowEnabled(item.Handle))
            .OrderBy(item => item.Bounds.Top).ToList();
        if (titles.Count != 1 || memos.Count != 3 || memos[1].Bounds.Top < memos[0].Bounds.Bottom ||
            memos[2].Bounds.Top < memos[1].Bounds.Bottom) return null;

        memos.Insert(0, titles[0]);
        return new Form { Window = window, Tabs = tabs, Sku = skuField.Handle, SiteSku = siteSku, Fields = memos };
    }

    private static void RequireForm(Form form)
    {
        if (GetForegroundWindow() != form.Window || Query(form.Tabs, GetSelectedTab) != DadosSiteTab ||
            Read(form.Sku).Trim() != form.SiteSku || form.Fields.Any(field => !IsWindowVisible(field.Handle) ||
                !IsWindowEnabled(field.Handle) || GetParent(field.Handle) != field.Parent))
            throw new InvalidOperationException("A janela, a aba ou o SKU mudou durante o preenchimento.");
    }

    private static Form OpenForm(string sku)
    {
        var product = OpenSku(sku);
        var form = GetForegroundWindow() == product ? Inspect(product, sku) : null;
        if (form == null)
            throw new InvalidOperationException("Nao reconheci o SKU e os quatro campos na aba Dados SITE.");
        RequireForm(form);
        return form;
    }

    internal static string Difference(string[] actual, string[] values)
    {
        string[] labels = { "Título", "Descrição curta", "Descrição longa", "Aplicação" };
        for (int i = 0; i < values.Length; i++)
        {
            var left = Normalize(actual[i]);
            var right = Normalize(values[i]);
            if (left == right) continue;
            int pos = 0;
            while (pos < left.Length && pos < right.Length && left[pos] == right[pos]) pos++;
            return string.Format("{0}, posição {1}. Vendas: {2} caracteres. Painel: {3}.",
                labels[i], pos + 1, left.Length, right.Length);
        }
        return null;
    }

    private static string CheckFields(Form form, string[] values)
    {
        RequireForm(form);
        return Difference(form.Fields.Select(field => Read(field.Handle)).ToArray(), values);
    }

    internal static bool IsSavePrompt(string title, string question)
    {
        string normalized = System.Text.RegularExpressions.Regex.Replace(question.Trim(), @"\s+", " ");
        if (title == "GTIN inválido")
        {
            string questionText = normalized.Replace("\"", "").Replace("'", "").Replace(")e deve", ") e deve");
            return string.Equals(questionText,
                "Campo GTIN - Cód. barras inválido! Este código é exigido pela Receita (NT 2021.003) e deve seguir um dos seguintes padrões: " +
                "- GTIN-8 (Código de barras numérico EAN-8); - GTIN-12 (Código de barras numérico UPC-A); " +
                "- GTIN-13 (Código de barras numérico EAN-13); - GTIN-14 (Código de barras numérico ITF-14). Tem certeza em continuar?",
                StringComparison.OrdinalIgnoreCase);
        }
        if (string.Equals(title, "Prosseguir?", StringComparison.OrdinalIgnoreCase))
            return string.Equals(normalized,
                "Já existe um Produto cadastrado com este(a) Referência. Deseja prosseguir com a Gravação?",
                StringComparison.OrdinalIgnoreCase) ||
                System.Text.RegularExpressions.Regex.IsMatch(normalized,
                    @"^Já existe um Produto cadastrado com este\(a\)\s+.*(GTIN|C[óo]d\.?\s*(de\s*)?barras).*\.\s*Deseja prosseguir com a Gravação\?$",
                    System.Text.RegularExpressions.RegexOptions.IgnoreCase);
        return title == "Data de recadastro" && string.Equals(normalized,
            "Deseja atualizar a Data de Recadastro deste Produto com a Data Atual?", StringComparison.OrdinalIgnoreCase);
    }

    private static void ConfirmSavePrompt(IntPtr window, uint owner, HashSet<string> confirmed)
    {
        uint process;
        GetWindowThreadProcessId(window, out process);
        if (process != owner || ClassName(window) != "#32770") return;
        string title = Caption(window);
        if (confirmed.Contains(title)) return;
        var controls = VisibleControls(window);
        var text = controls.Where(item => item.Type == "Static")
            .Select(item => Read(item.Handle)).Where(value => !string.IsNullOrWhiteSpace(value));
        if (!IsSavePrompt(title, string.Join(" ", text))) return;
        var yes = controls.SingleOrDefault(item => item.Type == "Button" && GetDlgCtrlID(item.Handle) == 6 &&
            Read(item.Handle).Replace("&", "") == "Sim" && IsWindowEnabled(item.Handle));
        if (yes != null && GetForegroundWindow() == window &&
            PostMessage(yes.Handle, 0x00F5, IntPtr.Zero, IntPtr.Zero))
            confirmed.Add(title);
    }

    private static void Finish(Form form, bool save)
    {
        uint owner;
        GetWindowThreadProcessId(form.Window, out owner);
        RequireForm(form);
        // Atalhos dos botões &Gravar e &Cancelar de TCad_Produtos.
        System.Windows.Forms.SendKeys.SendWait(save ? "%g" : "%c");
        var confirmed = new HashSet<string>();
        WaitForWindow(window =>
        {
            if (save && window != form.Window && window != productsWindow)
                ConfirmSavePrompt(window, owner, confirmed);
            return window == productsWindow && !IsWindowVisible(form.Window) &&
                VendasProcess(window) == owner && ProductsControl(window) != IntPtr.Zero;
        }, 20, save
                ? "Gravação incerta. Confira o aviso ou cadastro aberto antes de retomar."
                : "Não consegui voltar à lista de Produtos após a leitura.");
        // O Vendas exibe a lista antes de terminar de atualizar a grade.
        Thread.Sleep(save ? 1800 : 500);
        WaitForWindow(window =>
        {
            IntPtr response;
            return window == productsWindow &&
                SendMessage(window, 0, IntPtr.Zero, IntPtr.Zero, 0, 1500, out response) != IntPtr.Zero;
        }, 30, "A lista de Produtos ainda está ocupada após fechar o cadastro.");
    }

    public static void CheckStop()
    {
        if ((GetAsyncKeyState(0x1B) & 0x8000) != 0)
            throw new OperationCanceledException("Fila interrompida com Esc.");
    }

    public static string Fill(string sku, string[] values, bool save = false)
    {
        if (values == null || values.Length != 4 || values.Any(string.IsNullOrWhiteSpace))
            throw new ArgumentException("O preenchimento exige quatro campos validos.");
        CheckStop();
        // O símbolo ≤ não existe em Windows-1252. Preserve-o no HTML do site.
        values = values.Select((value, index) => index == 0 ? value : value.Replace("≤", "&le;")).ToArray();
        var form = OpenForm(sku);
        return FillForm(sku, form, values, save);
    }

    internal static string Audit(string sku, Func<string[], string[]> revise)
    {
        CheckStop();
        var form = OpenForm(sku);
        var fields = form.Fields.Select(field => Read(field.Handle)).ToArray();
        string[] values;
        try { values = revise((string[])fields.Clone()); }
        catch { Finish(form, false); throw; }
        if (CheckFields(form, fields) != null)
            throw new InvalidOperationException("Os campos mudaram durante a auditoria. Confira a ficha antes de retomar.");
        return FillForm(sku, form, values, true, fields);
    }

    private static string FillForm(string sku, Form form, string[] values, bool save, string[] original = null)
    {
        if (save && CheckFields(form, values) == null)
        {
            Finish(form, false);
            return "Já conferido, campos idênticos";
        }

        var before = original ?? form.Fields.Select(field => Read(field.Handle)).ToArray();
        int attempted = -1;
        try
        {
            for (var index = 0; index < values.Length; index++)
            {
                RequireForm(form);
                var handle = form.Fields[index].Handle;
                if (Read(handle) != before[index]) throw new InvalidOperationException("Um dos campos mudou antes da escrita.");
                if (Normalize(before[index]) == Normalize(values[index])) continue;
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
                RequireForm(form);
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
        if (!save) return "Aberto para revisão";
        CheckStop();
        if (CheckFields(form, values) != null)
            throw new InvalidOperationException("Os campos mudaram antes da gravação.");
        Finish(form, true);
        try
        {
            var saved = OpenForm(sku);
            string difference = CheckFields(saved, values);
            if (difference != null)
                throw new InvalidOperationException("Divergência na releitura. " + difference);
            Finish(saved, false);
            return "Gravado e conferido";
        }
        catch (Exception error)
        {
            throw new InvalidOperationException("Gravação enviada, confira o SKU. " + error.Message, error);
        }
    }

    private static string Normalize(string value)
    {
        return value.Replace("\r\n", "\n").Replace("\r", "\n");
    }
}
