using System.Runtime.InteropServices;

namespace Zhuoxu.Win32;

internal static class ComInterop
{
    public const int SWC_DESKTOP = 8;
    public const int SWFO_NEEDDISPATCH = 1;

    public static readonly Guid SID_STopLevelBrowser = new("4C96BE40-915C-11CF-99D3-00AA004AE837");
    public static readonly Guid IID_IShellBrowser = new("000214E2-0000-0000-C000-000000000046");

    [ComImport]
    [Guid("9BA05972-F6A8-11CF-A442-00A0C90A8F39")]
    [ClassInterface(ClassInterfaceType.None)]
    public class CShellWindows
    {
    }

    [ComImport]
    [Guid("85CB6900-4D95-11CF-960C-0080C7F4EE85")]
    [InterfaceType(ComInterfaceType.InterfaceIsIDispatch)]
    public interface IShellWindows
    {
        [return: MarshalAs(UnmanagedType.IDispatch)]
        object FindWindowSW(
            [MarshalAs(UnmanagedType.Struct)] ref object pvarloc,
            [MarshalAs(UnmanagedType.Struct)] ref object pvarlocRoot,
            int swClass,
            out int pHWND,
            int swfwOptions);
    }

    [ComImport]
    [Guid("6D5140C1-7436-11CE-8034-00AA006009FA")]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IServiceProvider
    {
        [return: MarshalAs(UnmanagedType.Interface)]
        object QueryService(ref Guid guidService, ref Guid riid);
    }

    [ComImport]
    [Guid("000214E2-0000-0000-C000-000000000046")]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IShellBrowser
    {
        void VTableGap01(); // GetWindow
        void VTableGap02(); // ContextSensitiveHelp
        void VTableGap03(); // InsertMenusSB
        void VTableGap04(); // SetMenuSB
        void VTableGap05(); // RemoveMenusSB
        void VTableGap06(); // SetStatusTextSB
        void VTableGap07(); // EnableModelessSB
        void VTableGap08(); // TranslateAcceleratorSB
        void VTableGap09(); // BrowseObject
        void VTableGap10(); // GetViewStateStream
        void VTableGap11(); // GetControlWindow
        void VTableGap12(); // SendControlMsg

        IShellView QueryActiveShellView();

        void VTableGap14(); // OnViewWindowActive
        void VTableGap15(); // SetToolbarItems
    }

    [ComImport]
    [Guid("000214E3-0000-0000-C000-000000000046")]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IShellView
    {
        void VTableGap01(); // GetWindow
        void VTableGap02(); // ContextSensitiveHelp
        void VTableGap03(); // TranslateAcceleratorA
        void VTableGap04(); // EnableModeless
        void VTableGap05(); // UIActivate
        void VTableGap06(); // Refresh
        void VTableGap07(); // CreateViewWindow
        void VTableGap08(); // DestroyViewWindow
        void VTableGap09(); // GetCurrentInfo
        void VTableGap10(); // AddPropertySheetPages

        [PreserveSig]
        int SaveViewState();

        void VTableGap12(); // SelectItem

        [return: MarshalAs(UnmanagedType.Interface)]
        object GetItemObject(uint aspectOfView, ref Guid riid);
    }

    public static IShellView GetDesktopShellView()
    {
        var shellWindows = (IShellWindows)new CShellWindows();
        object loc = 0;
        object unused = new object();
        object dispatch = shellWindows.FindWindowSW(
            ref loc,
            ref unused,
            SWC_DESKTOP,
            out _,
            SWFO_NEEDDISPATCH);

        var serviceProvider = (IServiceProvider)dispatch;
        Guid serviceId = SID_STopLevelBrowser;
        Guid interfaceId = IID_IShellBrowser;
        var browser = (IShellBrowser)serviceProvider.QueryService(ref serviceId, ref interfaceId);
        var view = browser.QueryActiveShellView();

        if (browser is not null) Marshal.ReleaseComObject(browser);
        Marshal.ReleaseComObject(dispatch);
        Marshal.ReleaseComObject(shellWindows);
        return view;
    }
}
