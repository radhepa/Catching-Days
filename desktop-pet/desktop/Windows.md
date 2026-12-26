# Catching Days Toad for Windows

Double-click **Start Toad.bat** or **Catching Days Toad.exe**. Click the toad to talk, drag it to move it, or slide it against the screen edge to peek. Right-click the toad or the tray icon to switch toads, toggle 3D, change the size, set reminders, or change **Start with Windows**. Ctrl+\ opens Toad. Ctrl+] opens Music Buddies when installed.

The controller, renderer and panels are Rust programs. Each visible surface uses a small Windows process. GDI draws the cards and icons, resvg draws the original toads, and standard edit controls handle Unicode input, clipboard, selection and undo. Closing a panel releases the process. Sticky notes stay open until hidden or settled. No WebView2, Electron, Node or browser installation is needed for these windows. Toad uses the system Chakra scripting library on demand for its pre-existing local conversation rules and optional StudyMon lines. No page is loaded. The toad uses simpler replies if the scripting library is unavailable.

Use Tab to move through fields and controls, Enter to activate an option, and Esc to dismiss. Scroll long lists with the wheel. Drag a note by its top strip. Its dot opens the color picker, the diamond toggles always-on-top, the check mark settles it and the cross closes its window. Ctrl+S saves and Ctrl+N makes another note.

## Data and recovery

Keep the executable with its assets, scripts and native folder. Toad reuses the profile beside the executable. It looks for the existing app folder in settings, the Radhe Labs Focus folder in your home directory, or the parent directory. You can also supply `"--app-dir=C:\path to Catching Days"` and `"--page=radhe-labs-focus.html"`. Choose the folder containing focus-data.json and the Catching Days art files. Open Catching Days once to create its save if needed.

Catching Days owns focus-data.json. Toad reads it and queues changes in desktop-pet-inbox.json. Keep the inbox until the app acknowledges the pending items. Back up the profile, save and inbox together before moving. Windows errors go to profile/desktop.log.

## Development

Quit Toad before replacing either executable. In a Windows checkout with Rust MSVC, the C++ build tools and the Windows SDK, run the following from the Toad folder.

```powershell
& '.\desktop\Build Windows.ps1'
cargo test --locked --release --manifest-path desktop/Cargo.toml
cargo test --locked --release --manifest-path native/Cargo.toml
node desktop/compare.cjs
python desktop/verify.py .. idle
python desktop/verify.py .. all
```

The comparison uses Node only as a development tool. The Windows integration checks require Python and psutil. The second argument is kept for compatibility with previous test runs. The panels load art from native/flat. The checks create temporary profiles and sample data. The idle check measures summed private committed memory for the process tree and CPU as a percentage of one logical core. An open window, animation, active session or larger save can use more memory.

The nine packed 3D models and tray icons live in native/models and the drawings in native/flat. Regenerate the meshes with `node native/build-models.cjs ..` after changing the source designs. The optional StudyMon add-on is detected locally.
