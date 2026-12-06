using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Net;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;

internal sealed class Pet : Form
{
    [DllImport("user32.dll")]
    private static extern bool SetForegroundWindow(IntPtr window);

    private static readonly Color TransparentKey = Color.FromArgb(115, 127, 121);
    private static readonly Color Paper = Color.FromArgb(253, 248, 231);
    private static readonly Color Ink = Color.FromArgb(33, 68, 56);
    private static readonly Color Leaf = Color.FromArgb(221, 235, 214);
    private static readonly Color Gold = Color.FromArgb(255, 227, 156);
    private static readonly string[] Moods = { "◡ 平静", "☀ 开心", "☾ 困倦", "♡ 害羞", "✦ 好奇" };
    private static readonly string[] Animations = { "character.gif", "wave.gif", "sway.gif", "sway.gif", "character.gif" };

    private readonly string api, token, assets;
    private readonly Panel drawer = new Panel();
    private readonly Panel wheel = new Panel();
    private readonly PictureBox pet = new Sprite();
    private readonly Label message = new Label();
    private readonly TextBox field = new TextBox();
    private readonly Timer idle = new Timer { Interval = 48 };
    private readonly Timer sync = new Timer { Interval = 1700 };
    private readonly NotifyIcon tray = new NotifyIcon();
    private readonly List<Button> moodButtons = new List<Button>();
    private readonly Image[] poses = new Image[Moods.Length];
    private int mood = -1;
    private int step;
    private bool busy, syncing, disconnected;
    private string view = "";

    private sealed class Sprite : PictureBox
    {
        public int Mood;
        protected override void OnPaint(PaintEventArgs e)
        {
            if (Image == null) return;
            ImageAnimator.UpdateFrames(Image);
            // Threshold alpha after resampling so the transparent key never bleeds into the outline.
            using (var frame = new Bitmap(96,96)) {
                using (var g = Graphics.FromImage(frame)) {
                    g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                    g.DrawImage(Image,0,0,96,96);
                    if (Mood == 3) g.FillEllipse(Brushes.LightPink,39,41,9,4);
                    if (Mood == 2) {
                        g.FillEllipse(Brushes.WhiteSmoke,40,31,11,11);
                        g.DrawArc(Pens.Black,42,34,7,4,0,180);
                    }
                    if (Mood == 4) {
                        g.FillEllipse(Brushes.White,40,30,13,13);
                        g.FillEllipse(Brushes.DarkSlateGray,44,32,7,9);
                        g.FillEllipse(Brushes.White,47,33,2,3);
                        using (var brow = new Pen(Color.DarkSlateGray, 1.5f))
                            g.DrawArc(brow,41,26,10,5,185,150);
                    }
                }
                using (var attributes = new System.Drawing.Imaging.ImageAttributes()) {
                    var matrix = new System.Drawing.Imaging.ColorMatrix();
                    matrix.Matrix33 = 255;
                    matrix.Matrix43 = -127;
                    attributes.SetColorMatrix(matrix);
                    e.Graphics.InterpolationMode = InterpolationMode.NearestNeighbor;
                    e.Graphics.PixelOffsetMode = PixelOffsetMode.Half;
                    e.Graphics.DrawImage(frame,new Rectangle(4,0,96,96),0,0,96,96,GraphicsUnit.Pixel,attributes);
                }
            }
        }
    }

    private Point anchor, startMouse, startWindow;
    private bool held, moved;
    private Form chat;
    private RichTextBox history;
    private TextBox draft;
    private Button send;
    private Label status;
    private bool chatting;

    private static Point Fit(Point p, Size size, Rectangle bounds)
    {
        return new Point(Math.Max(bounds.Left, Math.Min(p.X,bounds.Right-size.Width)),
                         Math.Max(bounds.Top, Math.Min(p.Y,bounds.Bottom-size.Height)));
    }

    private void PlaceChat()
    {
        if (chat == null || chat.IsDisposed) return;
        var bounds = Screen.FromPoint(anchor).WorkingArea;
        int x = Left - chat.Width + 6;
        if (x < bounds.Left) x = Right - 6;
        chat.Location = Fit(new Point(x,Top+48-chat.Height/2),chat.Size,bounds);
    }

    private void OpenChat()
    {
        ShowView("");
        if (chat == null) {
            chat = new Form { Text = "和刘看山聊聊", FormBorderStyle = FormBorderStyle.None,
                StartPosition = FormStartPosition.Manual, TopMost = true, ShowInTaskbar = false,
                ClientSize = new Size(320,376), BackColor = Paper, ForeColor = Ink, Font = Font };
            Round(chat,28);
            chat.Controls.Add(new Label { Text = "和刘看山聊聊", AutoSize = true, Location = new Point(16,15) });
            ButtonAt(chat,"×",276,9,30,29,chat.Hide).AccessibleName = "收起对话";
            history = new RichTextBox { Bounds = new Rectangle(14,48,292,194), ReadOnly = true,
                BackColor = Paper, ForeColor = Ink, BorderStyle = BorderStyle.None, DetectUrls = false };
            draft = new TextBox { Bounds = new Rectangle(14,250,292,64), Multiline = true,
                MaxLength = 600, AccessibleName = "对刘看山说", ScrollBars = ScrollBars.Vertical };
            status = new Label { Bounds = new Rectangle(14,326,210,43), Font = new Font(Font.FontFamily,9) };
            chat.Controls.AddRange(new Control[] {history,draft,status});
            send = ButtonAt(chat,"发送",232,325,74,36,()=>Conversation(true));
            chat.FormClosing += (sender,e) => {
                if(e.CloseReason == CloseReason.UserClosing){ e.Cancel=true; chat.Hide(); }
            };
        }
        PlaceChat();
        if(!chat.Visible) chat.Show(this);
        chat.Activate();
        draft.Focus();
        Conversation(false);
    }

    private async void Conversation(bool submit)
    {
        string text = draft.Text.Trim();
        if(chatting || (submit && text.Length == 0)) return;
        chatting = true;
        send.Enabled = false;
        draft.ReadOnly = submit;
        status.Text = submit ? "小刘正在听…" : "正在找回上次的对话…";
        try {
            var response = await Call(submit ? (object)new {op="conversation",text=text} : new {op="conversation"});
            history.Clear();
            foreach(Dictionary<string,object> line in (System.Collections.IEnumerable)response["messages"]) {
                bool mine = (string)line["role"]=="user";
                history.SelectionColor = mine ? Color.Teal : Ink;
                history.AppendText((mine ? "我" : "小刘") + "\n" + line["text"] + "\n\n");
            }
            if(history.TextLength==0) history.Text="我在这里。想说什么，都可以慢慢说。";
            history.SelectionStart=history.TextLength;
            history.ScrollToCaret();
            if(submit) draft.Clear();
            status.Text="对话会保存到当前账号";
        } catch { status.Text="暂时没连上，请稍后重试。"; }
        finally { chatting=false; draft.ReadOnly=false; send.Enabled=true; }
    }

    [STAThread]
    private static void Main(string[] args)
    {
        string token = Environment.GetEnvironmentVariable("XIAOLIU_PET_TOKEN");
        Uri origin;
        if (args.Length != 2 || String.IsNullOrEmpty(token) ||
            !Uri.TryCreate(args[0], UriKind.Absolute, out origin) || !origin.IsLoopback || origin.Scheme != "http")
            return;
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Application.Run(new Pet(origin, token, args[1]));
    }

    private Pet(Uri origin, string token, string assets)
    {
        api = new Uri(origin, "/api/desktop-pet").AbsoluteUri;
        this.token = token;
        this.assets = assets;
        Text = "刘看山 · 随时陪着你";
        FormBorderStyle = FormBorderStyle.None;
        TopMost = true;
        ShowInTaskbar = false;
        AutoScaleMode = AutoScaleMode.None;
        StartPosition = FormStartPosition.Manual;
        BackColor = TransparentKey;
        TransparencyKey = TransparentKey;
        Font = new Font("Microsoft YaHei UI", 10);
        KeyPreview = true;
        pet.BackColor = TransparentKey;
        pet.SizeMode = PictureBoxSizeMode.Zoom;
        pet.Cursor = Cursors.Hand;
        pet.TabStop = true;
        pet.AccessibleName = "刘看山，展开桌宠菜单";
        pet.MouseDown += (sender, e) => {
            if (e.Button != MouseButtons.Left) return;
            held = true;
            moved = false;
            startMouse = Cursor.Position;
            startWindow = Location;
            pet.Capture = true;
        };
        pet.MouseMove += (sender, e) => {
            if (!held) return;
            int dx = Cursor.Position.X - startMouse.X, dy = Cursor.Position.Y - startMouse.Y;
            if (!moved && Math.Abs(dx) + Math.Abs(dy) < 5) return;
            moved = true;
            Location = Fit(new Point(startWindow.X + dx, startWindow.Y + dy), Size, Screen.FromPoint(Cursor.Position).WorkingArea);
            anchor = new Point(Left + Width / 2, Top);
            PlaceChat();
        };
        pet.MouseUp += (sender, e) => {
            if (!held || e.Button != MouseButtons.Left) return;
            held = false;
            pet.Capture = false;
            if (!moved) ShowView(view == "" ? "menu" : "");
        };
        pet.MouseCaptureChanged += (sender, e) => { if (!pet.Capture) held = false; };
        Controls.Add(pet);
        drawer.BackColor = Paper;
        Controls.Add(drawer);
        wheel.BackColor = Paper;
        wheel.Size = new Size(232, 232);
        Round(wheel, 232);
        wheel.Paint += DrawWheel;
        Controls.Add(wheel);
        BuildWheel();
        field.Multiline = true;
        field.MaxLength = 500;
        field.ScrollBars = ScrollBars.Vertical;
        field.AccessibleName = "想投入漂流瓶的心情";
        field.ForeColor = Ink;
        field.BackColor = Color.White;
        field.BorderStyle = BorderStyle.FixedSingle;
        message.AutoEllipsis = false;
        message.ForeColor = Ink;
        message.BackColor = Paper;
        message.Size = new Size(229, 44);
        KeyDown += (sender, args) => {
            if (args.KeyCode == Keys.Escape) { ShowView(view == "menu" ? "" : "menu"); args.Handled = true; }
            else if ((args.KeyCode == Keys.Enter || args.KeyCode == Keys.Space) && pet.Focused) {
                ShowView(view == "" ? "menu" : ""); args.Handled = true;
            }
        };
        idle.Tick += (sender, args) => {
            if (held || !SystemInformation.UIEffectsEnabled) return;
            step++;
            int x = (int)(4 * Math.Sin(step / 25.0));
            int y = (int)(3 * Math.Sin(step / 13.0));
            pet.Location = new Point((ClientSize.Width - 104) / 2 + x, y + 4);
        };
        sync.Tick += async (sender, args) => await SyncMood();
        tray.Icon = SystemIcons.Application;
        tray.Text = "小刘回声漂流瓶";
        tray.ContextMenuStrip = new ContextMenuStrip();
        tray.ContextMenuStrip.Items.Add("唤出小刘", null, (sender, args) => RestoreFromTray());
        tray.ContextMenuStrip.Items.Add("退出桌宠", null, (sender, args) => Close());
        tray.DoubleClick += (sender, args) => RestoreFromTray();
        FormClosed += (sender, args) => {
            idle.Dispose();
            sync.Dispose();
            tray.Visible = false;
            tray.ContextMenuStrip.Dispose();
            tray.Dispose();
            pet.Image = null;
            foreach (Image pose in poses) if (pose != null) pose.Dispose();
        };
        Shown += async (sender, args) => { SetMood(0); idle.Start(); sync.Start(); await SyncMood(); };
        ShowView("");
    }

    private static void Round(Control control, int diameter)
    {
        int width = control.Width, height = control.Height;
        diameter = Math.Min(diameter, Math.Min(width, height));
        using (var outline = new GraphicsPath()) {
            outline.AddArc(0, 0, diameter, diameter, 180, 90);
            outline.AddArc(width - diameter, 0, diameter, diameter, 270, 90);
            outline.AddArc(width - diameter, height - diameter, diameter, diameter, 0, 90);
            outline.AddArc(0, height - diameter, diameter, diameter, 90, 90);
            outline.CloseFigure();
            if (control.Region != null) control.Region.Dispose();
            control.Region = new Region(outline);
        }
    }

    private Button ButtonAt(Control parent, string text, int x, int y, int width, int height, Action action)
    {
        var button = new Button { Text = text, Bounds = new Rectangle(x, y, width, height),
            BackColor = Leaf, ForeColor = Ink, FlatStyle = FlatStyle.Flat, Cursor = Cursors.Hand };
        button.FlatAppearance.BorderSize = 0;
        button.FlatAppearance.MouseOverBackColor = Gold;
        Round(button, 18);
        parent.Controls.Add(button);
        button.Click += (sender, args) => action();
        return button;
    }

    private void ShowView(string next)
    {
        view = next;
        drawer.SuspendLayout();
        foreach (Control control in new List<Control>(ControlsInDrawer())) {
            drawer.Controls.Remove(control);
            if (control != field && control != message) control.Dispose();
        }
        drawer.Visible = next == "menu" || next == "throw";
        wheel.Visible = next == "wheel";
        if (next == "menu") {
            drawer.Bounds = new Rectangle(9, 98, 253, 329);
            var heading = new Label { Text = "刘看山", Location = new Point(16, 12), AutoSize = true,
                ForeColor = Ink, Font = new Font(Font, FontStyle.Bold) };
            drawer.Controls.Add(heading);
            var close = ButtonAt(drawer, "×", 211, 7, 30, 29, () => ShowView(""));
            close.AccessibleName = "收起功能面板";
            ButtonAt(drawer, "跟他对话", 12, 43, 229, 37, OpenChat);
            ButtonAt(drawer, "投入我的心情", 12, 84, 229, 37, () => ShowView("throw"));
            ButtonAt(drawer, "打捞一个瓶子", 12, 125, 229, 37, () => SendAction("salvage"));
            ButtonAt(drawer, "切换表情", 12, 166, 229, 37, () => ShowView("wheel"));
            ButtonAt(drawer, "一键演示", 12, 207, 229, 37, () => SendAction("demo"));
            ButtonAt(drawer, "小刘回树屋", 12, 248, 229, 37, SendToTray);
            message.Location = new Point(12, 284);
            drawer.Controls.Add(message);
        } else if (next == "throw") {
            drawer.Bounds = new Rectangle(9, 98, 253, 219);
            field.Bounds = new Rectangle(12, 12, 229, 112);
            drawer.Controls.Add(field);
            ButtonAt(drawer, "返回", 12, 132, 85, 35, () => ShowView("menu"));
            ButtonAt(drawer, "投出瓶子", 105, 132, 136, 35, () => SendAction("throw"));
            message.Location = new Point(12, 173);
            drawer.Controls.Add(message);
        }
        if (drawer.Visible) Round(drawer, 28);
        drawer.ResumeLayout();
        wheel.Location = new Point(19, 100);
        Size = next == "" ? new Size(126, 102) : new Size(271, next == "menu" ? 431 : next == "throw" ? 322 : 338);
        pet.Bounds = new Rectangle((ClientSize.Width - 104) / 2, 4, 104, 96);
        var area = Screen.FromPoint(Cursor.Position).WorkingArea;
        if (anchor.IsEmpty) anchor = new Point(area.Right - 83, area.Bottom - 122);
        Location = Fit(new Point(anchor.X - Width / 2, anchor.Y), Size, Screen.FromPoint(anchor).WorkingArea);
        PlaceChat();
        if (next == "throw") field.Focus();
    }

    private IEnumerable<Control> ControlsInDrawer()
    {
        foreach (Control control in drawer.Controls) yield return control;
    }

    private void BuildWheel()
    {
        var center = ButtonAt(wheel, "返回", 90, 90, 52, 52, () => ShowView("menu"));
        Round(center, 52);
        for (int i = 0; i < Moods.Length; i++) {
            int index = i;
            double angle = i * Math.PI * 2 / Moods.Length;
            int x = 116 + (int)(75 * Math.Sin(angle)) - 33;
            int y = 116 - (int)(75 * Math.Cos(angle)) - 16;
            moodButtons.Add(ButtonAt(wheel, Moods[i], x, y, 66, 32, () => SelectMood(index)));
        }
    }

    private void DrawWheel(object sender, PaintEventArgs args)
    {
        args.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
        using (var pen = new Pen(Color.FromArgb(173, 196, 174), 1)) {
            args.Graphics.DrawEllipse(pen, 7, 7, 217, 217);
            args.Graphics.DrawEllipse(pen, 41, 41, 149, 149);
        }
    }

    private void SetMood(int next)
    {
        if (next < 0 || next >= Moods.Length || mood == next) return;
        mood = next;
        if (poses[next] == null) {
            string file = SystemInformation.UIEffectsEnabled ? Animations[next] : "still.gif";
            poses[next] = Image.FromFile(Path.Combine(assets, file));
        }
        ((Sprite)pet).Mood = next;
        pet.Image = poses[next];
        pet.Padding = new Padding(0);
        pet.Invalidate();
        for (int i = 0; i < moodButtons.Count; i++) moodButtons[i].BackColor = i == next ? Gold : Leaf;
    }
    private void SendToTray()
    {
        if (chat != null) chat.Hide();
        ShowView("");
        tray.Visible = true;
        Hide();
    }

    private void RestoreFromTray()
    {
        tray.Visible = false;
        Show();
        Activate();
    }

    private async void SelectMood(int next)
    {
        SetMood(next);
        ShowView("menu");
        try { await Call(new { op = "mood", mood = next }); }
        catch { message.Text = "表情已切换。暂时没连上网站。"; }
    }

    private async Task SyncMood()
    {
        if (syncing || busy) return;
        syncing = true;
        try {
            var state = await Call(new { op = "status" });
            SetMood(Convert.ToInt32(state["mood"]));
            if (disconnected) message.Text = "";
            disconnected = false;
        } catch {
            disconnected = true;
            if (!busy) message.Text = "暂时没连上网站。";
        } finally { syncing = false; }
    }

    private async void SendAction(string action)
    {
        if (busy) return;
        string text = action == "throw" ? field.Text.Trim() : "";
        if (action == "throw" && text.Length < 2) { message.Text = "先写下至少两个字吧。"; field.Focus(); return; }
        busy = true;
        field.ReadOnly = true;
        message.Text = "正在打开网页…";
        try {
            var intent = await Call(new { op = "action", action = action, text = text });
            string id = (string)intent["id"];
            await Task.Delay(2500);
            var status = await Call(new { op = "status", id = id });
            if (!Convert.ToBoolean(status["delivered"])) {
                Process.Start(new ProcessStartInfo((string)intent["url"]) { UseShellExecute = true });
                for (int attempt = 0; attempt < 16; attempt++) {
                    await Task.Delay(900);
                    status = await Call(new { op = "status", id = id });
                    if (Convert.ToBoolean(status["delivered"])) break;
                }
            }
            if (!Convert.ToBoolean(status["delivered"])) {
                message.Text = "请在打开小刘的原浏览器里继续。";
                return;
            }
            if (action == "throw") field.Clear();
            message.Text = "";
            ShowView("");
            FocusWebsiteWindow();
        } catch {
            message.Text = "网页暂时没接上。请打开小刘的网站后再试。";
        } finally {
            busy = false;
            field.ReadOnly = false;
        }
    }

    private static void FocusWebsiteWindow()
    {
        foreach (var process in Process.GetProcesses()) {
            using (process) {
                try {
                    string title = process.MainWindowTitle;
                    if (title.StartsWith("小刘回声漂流瓶", StringComparison.Ordinal) &&
                        process.MainWindowHandle != IntPtr.Zero) {
                        SetForegroundWindow(process.MainWindowHandle);
                        return;
                    }
                } catch (InvalidOperationException) { }
            }
        }
    }

    private Task<Dictionary<string, object>> Call(object payload)
    {
        return Task.Run(() => {
            var json = new JavaScriptSerializer();
            using (var client = new WebClient { Encoding = Encoding.UTF8, Proxy = null }) {
                client.Headers[HttpRequestHeader.ContentType] = "application/json";
                client.Headers[HttpRequestHeader.Authorization] = "Bearer " + token;
                return json.Deserialize<Dictionary<string, object>>(client.UploadString(api, "POST", json.Serialize(payload)));
            }
        });
    }
}
