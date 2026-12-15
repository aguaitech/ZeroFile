using System;
using System.Windows.Forms;
using System.IO;
using System.Text;

// CF_HDROP needs a local path. Materialize the file only when the shell asks for it.
public class ZeroFileDrop : IDataObject {
    private string token;
    private string[] paths;
    public ZeroFileDrop(string id) { token = id; }
    public string[] GetFormats(bool autoConvert) { return new string[] { DataFormats.FileDrop }; }
    public string[] GetFormats() { return GetFormats(true); }
    public bool GetDataPresent(string format, bool autoConvert) { return format == DataFormats.FileDrop; }
    public bool GetDataPresent(string format) { return GetDataPresent(format,true); }
    public bool GetDataPresent(Type format) { return format == typeof(string[]); }
    public object GetData(string format, bool autoConvert) {
        if (!GetDataPresent(format)) return null;
        if (paths == null) {
            Console.WriteLine("fetch " + token);
            string response = Console.ReadLine();
            if (String.IsNullOrEmpty(response)) return null;
            paths = Encoding.UTF8.GetString(Convert.FromBase64String(response)).Split('\0');
        }
        return paths;
    }
    public object GetData(string format) { return GetData(format,true); }
    public object GetData(Type format) { return GetDataPresent(format) ? GetData(DataFormats.FileDrop) : null; }
    public void SetData(string format, bool convert, object data) { throw new NotSupportedException(); }
    public void SetData(string format, object data) { throw new NotSupportedException(); }
    public void SetData(Type format, object data) { throw new NotSupportedException(); }
    public void SetData(object data) { throw new NotSupportedException(); }

    [STAThread]
    public static void Run() {
        using (Control control = new Control()) {
            control.CreateControl();
            Console.WriteLine("ready");
            string id;
            while ((id = Console.ReadLine()) != null) {
                if ((Control.MouseButtons & MouseButtons.Left) != 0)
                    control.DoDragDrop(new ZeroFileDrop(id), DragDropEffects.Copy);
                Console.WriteLine("end " + id);
            }
        }
    }
}
