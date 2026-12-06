using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using Microsoft.Win32;
using static Zhuoxu.Win32.NativeMethods;

namespace Zhuoxu.Win32;

public sealed class DesktopSession
{
    private const string DesktopBagKey = @"Software\Microsoft\Windows\Shell\Bags\1\Desktop";

    public string Version =>
        typeof(DesktopSession).Assembly.GetName().Version?.ToString(3) ?? "0.1.0";

    public static void EnablePerMonitorDpiAwareness()
    {
        try
        {
            if (SetProcessDpiAwarenessContext(new IntPtr(-4))) return;
        }
        catch
        {
            // fall through
        }

        try
        {
            if (SetProcessDpiAwareness(2) == 0) return;
        }
        catch
        {
            // fall through
        }

        try
        {
            SetProcessDPIAware();
        }
        catch
        {
            // best effort
        }
    }

    public PingResultDto Ping() => new()
    {
        Version = Version,
        ProtocolVersion = 1
    };

    public SnapshotDto GetState()
    {
        IntPtr lv = FindDesktopListViewWithRetry();
        if (!GetWindowRect(lv, out RECT lvRect))
        {
            throw new Win32Exception(Marshal.GetLastWin32Error(), "无法读取桌面图标列表窗口位置");
        }

        var monitors = GetMonitors();
        var virtualRect = VirtualRectFromMonitors(monitors);

        GetWindowThreadProcessId(lv, out uint pid);
        EnsureExplorerProcess(pid);

        IntPtr process = OpenProcess(
            PROCESS_VM_OPERATION | PROCESS_VM_READ | PROCESS_VM_WRITE,
            false,
            pid);
        if (process == IntPtr.Zero)
        {
            throw new Win32Exception(Marshal.GetLastWin32Error(), "无法打开 Explorer 进程，请以普通用户身份运行");
        }

        int itemSize = Marshal.SizeOf<LVITEMW>();
        const int textBytes = 2048;
        IntPtr remoteItem = VirtualAllocEx(process, IntPtr.Zero, new UIntPtr((uint)itemSize), MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE);
        IntPtr remoteText = VirtualAllocEx(process, IntPtr.Zero, new UIntPtr((uint)textBytes), MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE);
        IntPtr remotePoint = VirtualAllocEx(process, IntPtr.Zero, new UIntPtr(8u), MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE);

        if (remoteItem == IntPtr.Zero || remoteText == IntPtr.Zero || remotePoint == IntPtr.Zero)
        {
            if (remoteItem != IntPtr.Zero) VirtualFreeEx(process, remoteItem, UIntPtr.Zero, MEM_RELEASE);
            if (remoteText != IntPtr.Zero) VirtualFreeEx(process, remoteText, UIntPtr.Zero, MEM_RELEASE);
            if (remotePoint != IntPtr.Zero) VirtualFreeEx(process, remotePoint, UIntPtr.Zero, MEM_RELEASE);
            CloseHandle(process);
            throw new Win32Exception(Marshal.GetLastWin32Error(), "无法在 Explorer 进程中分配读取缓冲区");
        }

        var items = new List<ItemDto>();
        try
        {
            UIntPtr countValue = SendMessageValue(lv, LVM_GETITEMCOUNT, IntPtr.Zero, IntPtr.Zero);
            int count = unchecked((int)countValue.ToUInt64());
            if (count < 0) count = 0;

            for (int i = 0; i < count; i++)
            {
                SendMessageValue(lv, LVM_GETITEMPOSITION, (IntPtr)i, remotePoint);
                byte[] pointBuffer = new byte[8];
                ReadProcessMemory(process, remotePoint, pointBuffer, new UIntPtr((uint)pointBuffer.Length), out _);
                int x = BitConverter.ToInt32(pointBuffer, 0);
                int y = BitConverter.ToInt32(pointBuffer, 4);

                var item = new LVITEMW
                {
                    mask = LVIF_TEXT,
                    iItem = i,
                    iSubItem = 0,
                    pszText = remoteText,
                    cchTextMax = textBytes / 2
                };

                byte[] itemBuffer = new byte[itemSize];
                IntPtr local = Marshal.AllocHGlobal(itemSize);
                try
                {
                    Marshal.StructureToPtr(item, local, false);
                    Marshal.Copy(local, itemBuffer, 0, itemSize);
                }
                finally
                {
                    Marshal.FreeHGlobal(local);
                }

                WriteProcessMemory(process, remoteItem, itemBuffer, new UIntPtr((uint)itemSize), out _);
                UIntPtr charsValue = SendMessageValue(lv, LVM_GETITEMTEXTW, (IntPtr)i, remoteItem);
                int chars = unchecked((int)charsValue.ToUInt64());
                byte[] textBuffer = new byte[textBytes];
                ReadProcessMemory(process, remoteText, textBuffer, new UIntPtr((uint)textBuffer.Length), out _);
                int readBytes = chars > 0 && chars <= textBytes / 2 ? chars * 2 : textBytes;
                string name = Encoding.Unicode.GetString(textBuffer, 0, readBytes).TrimEnd('\0');
                if (name.IndexOf('\0') >= 0)
                {
                    name = name[..name.IndexOf('\0')];
                }

                int screenX = x + lvRect.Left;
                int screenY = y + lvRect.Top;
                var monitor = monitors.FirstOrDefault(entry => Contains(entry.Rect, screenX, screenY));

                items.Add(new ItemDto
                {
                    Index = i,
                    Name = name,
                    X = x,
                    Y = y,
                    ScreenX = screenX,
                    ScreenY = screenY,
                    Monitor = monitor?.Device ?? ""
                });
            }
        }
        finally
        {
            VirtualFreeEx(process, remoteItem, UIntPtr.Zero, MEM_RELEASE);
            VirtualFreeEx(process, remoteText, UIntPtr.Zero, MEM_RELEASE);
            VirtualFreeEx(process, remotePoint, UIntPtr.Zero, MEM_RELEASE);
            CloseHandle(process);
        }

        return new SnapshotDto
        {
            CapturedAt = DateTimeOffset.Now.ToString("O"),
            ViewRect = RectDto.From(lvRect.Left, lvRect.Top, lvRect.Right - lvRect.Left, lvRect.Bottom - lvRect.Top),
            VirtualRect = virtualRect,
            Monitors = monitors,
            Items = items,
            IconSize = GetIconSize(),
            Spacing = GetItemSpacing(lv),
            Flags = GetViewFlags()
        };
    }

    public ApplyResultDto ApplyPositions(List<ApplyPositionDto> positions, ApplyOptionsDto options)
    {
        var result = new ApplyResultDto
        {
            HelperVersion = Version,
            SaveViewState = options.SaveViewState
        };

        if (options.DryRun)
        {
            result.SaveViewState = false;
            result.Warnings.Add("dryRun：未移动图标");
            return result;
        }

        if (positions.Count == 0)
        {
            result.SaveViewState = false;
            return result;
        }

        var flags = GetViewFlags();
        if (flags.AutoArrange)
        {
            result.Warnings.Add("桌面“自动排列图标”已开启，位置可能被 Windows 重新排列。");
        }
        if (flags.SnapToGrid)
        {
            result.Warnings.Add("桌面“对齐到网格”已开启，位置可能被轻微吸附。");
        }

        IntPtr lv = FindDesktopListViewWithRetry();
        GetWindowThreadProcessId(lv, out uint pid);
        EnsureExplorerProcess(pid);

        IntPtr process = OpenProcess(
            PROCESS_VM_OPERATION | PROCESS_VM_READ | PROCESS_VM_WRITE,
            false,
            pid);
        if (process == IntPtr.Zero)
        {
            throw new Win32Exception(Marshal.GetLastWin32Error(), "无法打开 Explorer 进程");
        }

        IntPtr remotePoint = VirtualAllocEx(process, IntPtr.Zero, new UIntPtr(8u), MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE);
        if (remotePoint == IntPtr.Zero)
        {
            CloseHandle(process);
            throw new Win32Exception(Marshal.GetLastWin32Error(), "无法分配写入缓冲区");
        }

        bool redrawDisabled = false;
        try
        {
            SendMessageTimeout(lv, WM_SETREDRAW, IntPtr.Zero, IntPtr.Zero, SMTO_ABORTIFHUNG | SMTO_BLOCK, 2000, out _);
            redrawDisabled = true;

            if (options.Fast)
            {
                foreach (var position in positions)
                {
                    SendItemPosition(lv, process, remotePoint, position.Index, position.X, position.Y);
                }

                result.Moved = positions.Count;
                result.SaveViewState = false;
                return result;
            }

            // Windows may push an icon to the next free slot when its target is
            // still occupied. Apply moves in dependency order; when targets
            // form a cycle, park one icon in a free staging slot first.
            var currentPositions = ReadItemPositions(lv, process, remotePoint);
            var ordered = BuildSafeOrder(lv, positions, currentPositions, out int stagedCount);
            if (stagedCount > 0)
            {
                result.Warnings.Add($"检测到目标位置冲突，已临时移动 {stagedCount} 个图标");
            }

            foreach (var position in ordered)
            {
                SendItemPosition(lv, process, remotePoint, position.Index, position.X, position.Y);
            }

            SendMessageTimeout(lv, WM_SETREDRAW, (IntPtr)1, IntPtr.Zero, SMTO_ABORTIFHUNG | SMTO_BLOCK, 2000, out _);
            redrawDisabled = false;
            InvalidateRect(lv, IntPtr.Zero, true);
            UpdateWindow(lv);

            // Verify the positions. This is cheap for a few hundred icons and
            // makes the helper's result trustworthy even if a message is
            // ignored by Explorer.
            foreach (var position in positions)
            {
                SendMessageTimeout(
                    lv,
                    LVM_GETITEMPOSITION,
                    (IntPtr)position.Index,
                    remotePoint,
                    SMTO_ABORTIFHUNG | SMTO_BLOCK,
                    2000,
                    out _);
                byte[] pointBuffer = new byte[8];
                ReadProcessMemory(process, remotePoint, pointBuffer, new UIntPtr((uint)pointBuffer.Length), out _);
                int x = BitConverter.ToInt32(pointBuffer, 0);
                int y = BitConverter.ToInt32(pointBuffer, 4);
                if (Math.Abs(x - position.X) <= 3 && Math.Abs(y - position.Y) <= 3)
                {
                    result.Moved++;
                }
                else
                {
                    result.Failed++;
                }
            }
        }
        finally
        {
            if (redrawDisabled)
            {
                SendMessageTimeout(lv, WM_SETREDRAW, (IntPtr)1, IntPtr.Zero, SMTO_ABORTIFHUNG | SMTO_BLOCK, 2000, out _);
                InvalidateRect(lv, IntPtr.Zero, true);
                UpdateWindow(lv);
            }
            VirtualFreeEx(process, remotePoint, UIntPtr.Zero, MEM_RELEASE);
            CloseHandle(process);
        }

        if (options.SaveViewState)
        {
            if (result.Failed == 0)
            {
                Thread.Sleep(120);
                try
                {
                    SaveViewState();
                    result.SaveViewState = true;
                }
                catch (Exception exception)
                {
                    result.SaveViewState = false;
                    result.Warnings.Add($"SaveViewState 失败：{exception.Message}");
                }
            }
            else
            {
                result.SaveViewState = false;
                result.Warnings.Add("部分图标位置未生效，已跳过 SaveViewState");
            }
        }
        else
        {
            result.SaveViewState = false;
        }

        return result;
    }

    private static void SendItemPosition(
        IntPtr lv,
        IntPtr process,
        IntPtr remotePoint,
        int index,
        int x,
        int y)
    {
        if (x is >= short.MinValue and <= short.MaxValue &&
            y is >= short.MinValue and <= short.MaxValue)
        {
            int packed = ((y & 0xFFFF) << 16) | (x & 0xFFFF);
            SendMessageTimeout(
                lv,
                LVM_SETITEMPOSITION,
                (IntPtr)index,
                (IntPtr)packed,
                SMTO_ABORTIFHUNG | SMTO_BLOCK,
                2000,
                out _);
            return;
        }

        byte[] pointBuffer = new byte[8];
        BitConverter.GetBytes(x).CopyTo(pointBuffer, 0);
        BitConverter.GetBytes(y).CopyTo(pointBuffer, 4);
        WriteProcessMemory(process, remotePoint, pointBuffer, new UIntPtr((uint)pointBuffer.Length), out _);
        SendMessageTimeout(
            lv,
            LVM_SETITEMPOSITION32,
            (IntPtr)index,
            remotePoint,
            SMTO_ABORTIFHUNG | SMTO_BLOCK,
            2000,
            out _);
    }

    private static Dictionary<int, (int X, int Y)> ReadItemPositions(
        IntPtr lv,
        IntPtr process,
        IntPtr remotePoint)
    {
        var positions = new Dictionary<int, (int X, int Y)>();
        UIntPtr countValue = SendMessageValue(lv, LVM_GETITEMCOUNT, IntPtr.Zero, IntPtr.Zero);
        int count = unchecked((int)countValue.ToUInt64());
        if (count < 0) count = 0;

        for (int i = 0; i < count; i += 1)
        {
            SendMessageValue(lv, LVM_GETITEMPOSITION, (IntPtr)i, remotePoint);
            byte[] buffer = new byte[8];
            ReadProcessMemory(process, remotePoint, buffer, new UIntPtr((uint)buffer.Length), out _);
            positions[i] = (BitConverter.ToInt32(buffer, 0), BitConverter.ToInt32(buffer, 4));
        }

        return positions;
    }

    private static List<(int Index, int X, int Y)> BuildSafeOrder(
        IntPtr lv,
        List<ApplyPositionDto> positions,
        Dictionary<int, (int X, int Y)> currentPositions,
        out int stagedCount)
    {
        var pending = new List<ApplyPositionDto>(positions);
        var current = new Dictionary<int, (int X, int Y)>(currentPositions);
        var targets = positions.Select((position) => (position.X, position.Y)).ToList();
        var staged = new HashSet<int>();
        var usedStaging = new List<(int X, int Y)>();
        var ordered = new List<(int Index, int X, int Y)>();
        stagedCount = 0;

        while (pending.Count > 0)
        {
            int chosen = -1;
            for (int i = 0; i < pending.Count; i += 1)
            {
                var move = pending[i];
                bool blocked = false;
                foreach (var other in pending)
                {
                    if (other.Index == move.Index) continue;
                    if (current.TryGetValue(other.Index, out var position) &&
                        Near(position.X, position.Y, move.X, move.Y))
                    {
                        blocked = true;
                        break;
                    }
                }

                if (blocked) continue;
                chosen = i;
                break;
            }

            if (chosen >= 0)
            {
                var move = pending[chosen];
                ordered.Add((move.Index, move.X, move.Y));
                current[move.Index] = (move.X, move.Y);
                pending.RemoveAt(chosen);
                continue;
            }

            int candidateIndex = pending.FindIndex((move) => !staged.Contains(move.Index));
            if (candidateIndex < 0)
            {
                foreach (var move in pending)
                {
                    ordered.Add((move.Index, move.X, move.Y));
                }
                break;
            }

            var candidate = pending[candidateIndex];
            var slot = FindFreeSlot(lv, current.Values.ToList(), targets, usedStaging);
            usedStaging.Add(slot);
            staged.Add(candidate.Index);
            stagedCount += 1;
            ordered.Add((candidate.Index, slot.X, slot.Y));
            current[candidate.Index] = slot;
        }

        return ordered;
    }

    private static (int X, int Y) FindFreeSlot(
        IntPtr lv,
        List<(int X, int Y)> currentPoints,
        List<(int X, int Y)> targetPoints,
        List<(int X, int Y)> usedStaging)
    {
        var spacing = GetItemSpacing(lv);
        GetWindowRect(lv, out RECT rect);
        int width = Math.Max(1, rect.Right - rect.Left);
        int height = Math.Max(1, rect.Bottom - rect.Top);
        int originX = currentPoints.Count > 0 ? currentPoints.Min((point) => point.X) : 0;
        int originY = currentPoints.Count > 0 ? currentPoints.Min((point) => point.Y) : 0;
        int columns = Math.Max(1, width / Math.Max(1, spacing.X));
        int rows = Math.Max(1, height / Math.Max(1, spacing.Y));

        for (int row = 0; row < rows + currentPoints.Count + targetPoints.Count; row += 1)
        {
            for (int column = 0; column < columns; column += 1)
            {
                int x = originX + column * spacing.X;
                int y = originY + row * spacing.Y;
                if (NearAny(currentPoints, x, y, spacing) ||
                    NearAny(targetPoints, x, y, spacing) ||
                    usedStaging.Any((point) => Near(point.X, point.Y, x, y)))
                {
                    continue;
                }

                return (x, y);
            }
        }

        int startX = Math.Max(
            currentPoints.Count > 0 ? currentPoints.Max((point) => point.X) : 0,
            targetPoints.Count > 0 ? targetPoints.Max((point) => point.X) : 0) + spacing.X * 2;
        int startY = originY;
        for (int slot = 0; ; slot += 1)
        {
            int x = startX + (slot % 20) * spacing.X;
            int y = startY + (slot / 20) * spacing.Y;
            if (NearAny(currentPoints, x, y, spacing) ||
                NearAny(targetPoints, x, y, spacing) ||
                usedStaging.Any((point) => Near(point.X, point.Y, x, y)))
            {
                continue;
            }

            return (x, y);
        }
    }

    private static bool Near(int x1, int y1, int x2, int y2) =>
        Math.Abs(x1 - x2) <= 1 && Math.Abs(y1 - y2) <= 1;

    private static bool NearAny(
        List<(int X, int Y)> points,
        int x,
        int y,
        SpacingDto spacing)
    {
        int halfX = Math.Max(2, spacing.X / 2);
        int halfY = Math.Max(2, spacing.Y / 2);
        foreach (var point in points)
        {
            if (Math.Abs(point.X - x) < halfX && Math.Abs(point.Y - y) < halfY)
            {
                return true;
            }
        }

        return false;
    }

    public void SaveViewState()
    {
        var view = ComInterop.GetDesktopShellView();
        try
        {
            int hr = view.SaveViewState();
            if (hr != 0)
            {
                throw new COMException($"IShellView.SaveViewState 返回 0x{hr:X8}", hr);
            }
        }
        finally
        {
            Marshal.ReleaseComObject(view);
        }
    }

    public BackupResultDto BackupRegistry(string destDir)
    {
        Directory.CreateDirectory(destDir);
        string stamp = DateTime.Now.ToString("yyyyMMdd-HHmmss");
        string binPath = Path.Combine(destDir, $"IconLayouts-{stamp}.bin");
        string regPath = Path.Combine(destDir, $"IconLayouts-{stamp}.reg");

        using (var key = Registry.CurrentUser.OpenSubKey(DesktopBagKey))
        {
            if (key?.GetValue("IconLayouts") is not byte[] bytes || bytes.Length == 0)
            {
                throw new InvalidOperationException("REGISTRY_VALUE_NOT_FOUND: IconLayouts");
            }
            File.WriteAllBytes(binPath, bytes);
        }

        string? exported = null;
        try
        {
            var startInfo = new ProcessStartInfo
            {
                FileName = "reg.exe",
                Arguments = $"export \"HKCU\\{DesktopBagKey}\" \"{regPath}\" /y",
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardOutput = true,
                RedirectStandardError = true
            };
            using var process = Process.Start(startInfo);
            if (process is not null && process.WaitForExit(5000))
            {
                if (process.ExitCode == 0 && File.Exists(regPath))
                {
                    exported = regPath;
                }
            }
            else if (process is not null)
            {
                try { process.Kill(); } catch { }
            }
        }
        catch
        {
            exported = null;
        }

        return new BackupResultDto
        {
            BinPath = binPath,
            RegPath = exported
        };
    }

    public void RestoreRegistry(string binPath)
    {
        byte[] bytes = File.ReadAllBytes(binPath);
        using var key = Registry.CurrentUser.CreateSubKey(DesktopBagKey, true);
        key.SetValue("IconLayouts", bytes, RegistryValueKind.Binary);
    }

    private static IntPtr FindDesktopListViewWithRetry()
    {
        for (int attempt = 0; attempt < 50; attempt++)
        {
            IntPtr listView = FindDesktopListView();
            if (listView != IntPtr.Zero) return listView;
            Thread.Sleep(200);
        }
        throw new InvalidOperationException("DESKTOP_LISTVIEW_NOT_FOUND: 找不到桌面图标列表，Explorer 可能正在重启");
    }

    private static IntPtr FindDesktopListView()
    {
        IntPtr progman = FindWindow("Progman", null);
        IntPtr defView = IntPtr.Zero;
        if (progman != IntPtr.Zero)
        {
            defView = FindWindowEx(progman, IntPtr.Zero, "SHELLDLL_DefView", null);
        }

        if (defView == IntPtr.Zero)
        {
            IntPtr found = IntPtr.Zero;
            EnumWindows((hwnd, _) =>
            {
                IntPtr candidate = FindWindowEx(hwnd, IntPtr.Zero, "SHELLDLL_DefView", null);
                if (candidate == IntPtr.Zero) return true;
                found = candidate;
                return false;
            }, IntPtr.Zero);
            defView = found;
        }

        if (defView == IntPtr.Zero) return IntPtr.Zero;
        IntPtr listView = FindWindowEx(defView, IntPtr.Zero, "SysListView32", "FolderView");
        if (listView == IntPtr.Zero)
        {
            listView = FindWindowEx(defView, IntPtr.Zero, "SysListView32", null);
        }
        return listView;
    }

    private static List<MonitorDto> GetMonitors()
    {
        var monitors = new List<MonitorDto>();
        EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, (IntPtr hMonitor, IntPtr hdc, ref RECT rect, IntPtr data) =>
        {
            var info = new MONITORINFOEX
            {
                cbSize = Marshal.SizeOf<MONITORINFOEX>(),
                szDevice = string.Empty
            };
            if (!GetMonitorInfo(hMonitor, ref info)) return true;

            uint dpi = 96;
            try
            {
                if (GetDpiForMonitor(hMonitor, MDT_EFFECTIVE_DPI, out uint dpiX, out _) == 0 && dpiX > 0)
                {
                    dpi = dpiX;
                }
            }
            catch
            {
                dpi = 96;
            }

            int width = info.rcMonitor.Right - info.rcMonitor.Left;
            int height = info.rcMonitor.Bottom - info.rcMonitor.Top;
            int workWidth = info.rcWork.Right - info.rcWork.Left;
            int workHeight = info.rcWork.Bottom - info.rcWork.Top;

            monitors.Add(new MonitorDto
            {
                Device = info.szDevice,
                Rect = RectDto.From(info.rcMonitor.Left, info.rcMonitor.Top, width, height),
                WorkArea = RectDto.From(info.rcWork.Left, info.rcWork.Top, workWidth, workHeight),
                Primary = (info.dwFlags & MONITORINFOF_PRIMARY) != 0,
                Dpi = dpi,
                Scale = dpi / 96.0
            });
            return true;
        }, IntPtr.Zero);

        return monitors.OrderBy(monitor => monitor.Device, StringComparer.OrdinalIgnoreCase).ToList();
    }

    private static RectDto VirtualRectFromMonitors(List<MonitorDto> monitors)
    {
        if (monitors.Count == 0)
        {
            int width = Math.Max(1, GetSystemMetrics(SM_CXVIRTUALSCREEN));
            int height = Math.Max(1, GetSystemMetrics(SM_CYVIRTUALSCREEN));
            return RectDto.From(GetSystemMetrics(SM_XVIRTUALSCREEN), GetSystemMetrics(SM_YVIRTUALSCREEN), width, height);
        }

        int left = monitors.Min(monitor => monitor.Rect.Left);
        int top = monitors.Min(monitor => monitor.Rect.Top);
        int right = monitors.Max(monitor => monitor.Rect.Right);
        int bottom = monitors.Max(monitor => monitor.Rect.Bottom);
        return RectDto.From(left, top, right - left, bottom - top);
    }

    private static void EnsureExplorerProcess(uint pid)
    {
        try
        {
            using var process = Process.GetProcessById((int)pid);
            if (!string.Equals(process.ProcessName, "explorer", StringComparison.OrdinalIgnoreCase))
            {
                throw new InvalidOperationException($"NOT_EXPLORER: 目标进程不是 Explorer（{process.ProcessName}）");
            }
        }
        catch (ArgumentException)
        {
            throw new InvalidOperationException("EXPLORER_NOT_FOUND: Explorer 进程已退出");
        }
    }

    private static bool Contains(RectDto rect, int x, int y) =>
        x >= rect.Left && x < rect.Right && y >= rect.Top && y < rect.Bottom;

    private static SpacingDto GetItemSpacing(IntPtr listView)
    {
        UIntPtr value = SendMessageValue(listView, LVM_GETITEMSPACING, IntPtr.Zero, IntPtr.Zero);
        ulong raw = value.ToUInt64();
        int x = (int)(raw & 0xFFFF);
        int y = (int)((raw >> 16) & 0xFFFF);
        return new SpacingDto
        {
            X = x > 0 ? x : 75,
            Y = y > 0 ? y : 98
        };
    }

    private static int GetIconSize()
    {
        try
        {
            using var key = Registry.CurrentUser.OpenSubKey(DesktopBagKey);
            object? value = key?.GetValue("IconSize");
            return value is int size && size > 0 ? size : 48;
        }
        catch
        {
            return 48;
        }
    }

    private static ViewFlagsDto GetViewFlags()
    {
        try
        {
            using var key = Registry.CurrentUser.OpenSubKey(DesktopBagKey);
            object? value = key?.GetValue("FFlags");
            int raw = value is int flags ? flags : 0;
            return new ViewFlagsDto
            {
                AutoArrange = (raw & 0x1) != 0,
                SnapToGrid = (raw & 0x4) != 0,
                Raw = raw
            };
        }
        catch
        {
            return new ViewFlagsDto();
        }
    }

    private static UIntPtr SendMessageValue(IntPtr hWnd, uint message, IntPtr wParam, IntPtr lParam)
    {
        SendMessageTimeout(
            hWnd,
            message,
            wParam,
            lParam,
            SMTO_ABORTIFHUNG | SMTO_BLOCK,
            2000,
            out UIntPtr result);
        return result;
    }
}
