# Prism

> [!IMPORTANT]  
> Used various LLMs as a playground for code generation and assistance in forking/structuring/coding the project.

Prism is a Qt 6 desktop app that turns supported shader inputs into installable KWin effects for KDE Plasma 6.

Supported inputs:

- two GLSL fragment shaders (`open_color` and `close_color`)
- a supported `.kdl` file with `window-open` and `window-close` custom shaders

Generated effects are installed under:

```text
~/.local/share/kwin/effects/kwin6_effect_glsl_<category-id>_<effect-name>
```

Prism reloads KWin so new effects appear in System Settings.

## UI

- **Import Effect**: name, category, shader/KDL input, install
- **Manage Effects**: list/search/remove Prism-installed effects
- **About**: version, author, project link

## Categories

- `open-close` (Window Open/Close Animation)
- `minimize-restore` (Minimize/Restore Animation)

## Import rules

### GLSL

- first shader must expose `open_color`
- second shader must expose `close_color`
- optional reuse of first shader for both directions

### KDL

Supported only when `.kdl` contains:

- `window-open` + `custom-shader`
- `window-close` + `custom-shader`

If `duration-ms` exists in `window-open`, Prism uses it as default duration.

## Requirements

- KDE Plasma 6 / KWin 6
- Qt 6 (`Core`, `DBus`, `Widgets`)
- CMake 3.20+
- C++20 compiler

## Build and run

```bash
cmake -S . -B build
cmake --build build
./build/prism
```

Use a fresh build dir if needed:

```bash
cmake -S . -B build-prism
cmake --build build-prism
./build-prism/prism
```

## CLI install

```bash
./build/prism --install --name "My Effect" --category open-close --first /path/open.glsl --second /path/close.glsl
```

Options:

- `--install`
- `--name <name>`
- `--category <open-close|minimize-restore>`
- `--kdl <path>`
- `--first <path>`
- `--second <path>`
- `--reuse-first-for-both`
- `--taskbar-anchor <off|bottom-center|center|top-center|left-center|right-center>` (minimize-restore only)
- `--reverse-on-interrupt` (requires taskbar movement)

Unknown or missing `--category` defaults to `open-close`.

## Taskbar movement

Choose **Minimize/Restore Animation** in **Import Effect**. Under **Taskbar movement**, select the point inside the window where the last pixels disappear and the first pixels return. Prism moves that point to the centre of the task button. The shader controls the shape and keeps its original timing. Prism adds no scaling or fading.

Leave movement **Off** (the default) if the shader has no single endpoint. Choosing an anchor does not rewrite the shader or rotate it to face the panel. If the task manager does not publish a button rectangle, Prism uses a panel centre on the window's screen or the lower centre of that screen.

For **Polar Taskbar v3**, choose **Bottom centre** and check **Reverse on quick toggles**. Use the corrected v3 pair with the origin `vec2(0.5, 1.0)` in both shaders. If the standalone package is installed, this command imports its sources under a separate Prism name.

```bash
raw="$HOME/.local/share/kwin/effects/kwin6_effect_polar_taskbar/contents/raw"
./build/prism --install --name "Polar Taskbar (Prism)" --category minimize-restore \
  --first "$raw/restore.glsl" --second "$raw/minimize.glsl" \
  --taskbar-anchor bottom-center --reverse-on-interrupt
```

Select the new minimize effect in **System Settings → Animations**. To check alignment, temporarily slow the effect and minimize an off-centre window, then restore it from its task button. The last and first visible pieces should travel to and from that button.

Quick reversal plays the active shader and movement backwards when interrupted. Leave it unchecked if the two shaders look different. Prism then cancels both tracks and starts the other shader. **Rebuild Effect** preserves both options. Earlier imports keep their original in-place behaviour.

Run `node --test tests/taskbar.mjs` after building to check the generated scripts with a simulated KWin session. The tests use a temporary profile.

## Notes

- Prism validates `open_color` and `close_color`; missing entry points fail install.
- Installed effects can be removed from **Manage Effects**.
- After installing, Prism has KWin load the effect to confirm its shaders compile, and reports KWin's errors if they don't. **Manage Effects** re-checks every effect, so breakage after a Plasma upgrade shows up there.
- **Rebuild Effect** regenerates an effect from its stored original sources with the current Prism version, keeping its enabled state and settings. Use it for effects marked outdated.
- If KWin reload fails, Prism keeps the generated package and reports the failure.

## Version

- `0.5.1`
- Pete Vagiakos
- <https://www.github.com/Kombatant/prism>
