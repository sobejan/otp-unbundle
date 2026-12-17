// The decoder modules in ./core were written as dependency-free browser scripts that read
// these three libraries from window. Bundle them locally and expose them before first use.
import jsQR from "jsqr";
import qrcode from "qrcode-generator";
import JSZip from "jszip";

window.jsQR = jsQR;
window.qrcode = qrcode;
window.JSZip = JSZip;
