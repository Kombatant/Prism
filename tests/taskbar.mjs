// Run with node --test tests/taskbar.mjs after building Prism in build/.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { runInNewContext } from 'node:vm';

const root = mkdtempSync(join(tmpdir(), 'prism-test-'));
after(() => rmSync(root, { recursive: true, force: true }));
const shader = join(root, 'pair.glsl');
writeFileSync(shader, ['open', 'close'].map(name =>
    `vec4 ${name}_color(vec3 p, vec3 size) { return vec4(niri_clamped_progress); }\n`).join(''));

function install(args, category = 'minimize-restore', input = ['--first', shader, '--reuse-first-for-both']) {
    return spawnSync(process.env.PRISM || './build/prism', [
        '--install', '--name', 'Test', '--category', category, ...input, ...args,
    ], {
        encoding: 'utf8',
        env: { ...process.env, HOME: root, XDG_DATA_HOME: root, XDG_CONFIG_HOME: root,
            QT_QPA_PLATFORM: 'offscreen', DBUS_SESSION_BUS_ADDRESS: 'unix:path=' + join(root, 'no-bus') },
    });
}

function generate(args, input) {
    const result = install(args, 'minimize-restore', input);
    assert.equal(result.status, 0, result.error || result.stderr);
    const pkg = join(root, 'kwin/effects/kwin6_effect_glsl_minimize-restore_test');
    return {
        manifest: JSON.parse(readFileSync(join(pkg, 'import.json'), 'utf8')),
        script: readFileSync(join(pkg, 'contents/code/main.js'), 'utf8'),
    };
}

const bottom = ['--taskbar-anchor', 'bottom-center'];
test('movement is opt-in and invalid combinations fail before installation', () => {
    const legacy = generate([]);
    assert.equal(legacy.manifest.taskbarAnchor, undefined);
    assert.doesNotMatch(legacy.script, /Effect\.Translation/);
    assert.equal(generate(['--taskbar-anchor', 'off']).script, legacy.script);
    assert.equal(install(bottom, 'open-close').status, 1);
    assert.equal(install(['--taskbar-anchor', 'unknown']).status, 1);
    assert.equal(install(['--reverse-on-interrupt']).status, 1);
});

function signal() {
    return { connect(fn) { this.emit = fn; } };
}

function runtime(script) {
    const calls = [], redirects = [], cancels = [];
    const effects = { windowAdded: signal(), stackingOrder: [] };
    const effect = {
        configChanged: signal(), animationEnded: signal(),
        readConfig: (key, fallback) => fallback,
        addFragmentShader: (_, file) => file,
    };
    const api = {
        effects, effect, console: { error() {} }, animationTime: ms => ms,
        Effect: { MapTexture: 1, ShaderUniform: 'shader', Translation: 'move',
            Forward: 1, Backward: -1, WindowForceBlurRole: 'blur', WindowForceBackgroundContrastRole: 'contrast' },
        QEasingCurve: { Linear: 'linear', InQuad: 'in', OutQuad: 'out' },
        animate(options) { calls.push(options); return [calls.length * 2, calls.length * 2 + 1]; },
        redirect(ids, direction) { redirects.push([ids, direction]); return true; },
        cancel(ids) { cancels.push(ids); },
    };
    runInNewContext(script, api);
    function addWindow() {
        const win = {
            normalWindow: true, managed: true, minimizedChanged: signal(),
            geometry: { x: 100, y: 80, width: 800, height: 600 },
            iconGeometry: { x: 300, y: 1040, width: 40, height: 40 },
            setData(key, value) { this[key] = value; },
            toggle() { this.minimized = !this.minimized; this.minimizedChanged.emit(); },
        };
        effects.windowAdded.emit(win);
        return win;
    }
    return { api, addWindow, calls, redirects, cancels };
}

const xy = point => [point.value1, point.value2];
test('both tracks reverse together and fresh runs read the latest button', () => {
    const { script, manifest } = generate([...bottom, '--reverse-on-interrupt']);
    assert.equal(manifest.taskbarAnchor, 'bottom-center');
    assert.equal(manifest.reverseOnInterrupt, true);
    const { api, addWindow, calls, redirects, cancels } = runtime(script);
    const w = addWindow(), other = addWindow();
    w.toggle();
    const [shader, move] = calls[0].animations;
    assert.equal(calls[0].animations.length, 2);
    assert.equal(calls[0].curve, 'linear');
    assert.equal(calls[0].keepAlive, false);
    assert.deepEqual([shader.type, shader.fragmentShader, shader.uniform, shader.from, shader.to],
        ['shader', 'close.frag', 'uProgress', 0, 1]);
    assert.deepEqual([move.type, move.curve, ...xy(move.from), ...xy(move.to)], ['move', 'in', 0, 0, -180, 380]);
    other.toggle();
    w.toggle();
    w.toggle();
    assert.deepEqual(redirects, [[[2, 3], -1], [[2, 3], 1]]);
    assert.equal(calls.length, 2);
    api.effect.animationEnded.emit(w);
    assert.equal(w.blur, null);
    assert.equal(other.blur, false);
    w.iconGeometry.x = -1200;
    w.toggle();
    const [restore, back] = calls[2].animations;
    assert.equal(restore.fragmentShader, 'open.frag');
    assert.deepEqual([back.curve, ...xy(back.from), ...xy(back.to)], ['out', -1680, 380, 0, 0]);
    api.redirect = () => false;
    w.toggle();
    assert.deepEqual(cancels, [[6, 7]]);
    assert.equal(calls.length, 4);
    api.effects.hasActiveFullScreenEffect = true;
    w.toggle();
    assert.equal(w.contrast, null);
    assert.equal(calls.length, 4);
});

test('missing buttons use a local panel or screen and asymmetric shaders restart', () => {
    const { api, addWindow, calls, cancels } = runtime(generate(bottom).script);
    const w = addWindow();
    w.screen = { geometry: { x: -1920, y: 0, width: 1920, height: 1080 } };
    w.iconGeometry.width = NaN;
    api.effects.stackingOrder = [
        { dock: true, geometry: { x: 0, y: 0, width: 2560, height: 40 } },
        { dock: true, geometry: { x: -1920, y: 0, width: 1920, height: 40 } },
    ];
    w.toggle();
    assert.deepEqual(xy(calls[0].animations[1].to), [-1460, -660]);
    api.effects.stackingOrder = [];
    delete w.iconGeometry;
    w.toggle();
    assert.deepEqual(cancels, [[2, 3]]);
    assert.deepEqual(xy(calls[1].animations[1].from), [-1460, 388]);
    api.effect.animationEnded.emit(w);
    api.animate = () => { throw Error('animation failed'); };
    assert.throws(() => w.toggle(), /animation failed/);
    assert.equal(w.blur, null);
});

test('KDL duration and the selected window point are independent', () => {
    const kdl = join(root, 'test.kdl');
    const source = readFileSync(shader, 'utf8');
    writeFileSync(kdl, `window-open { duration-ms 400; custom-shader r"${source}" }
window-close { custom-shader r"${source}" }`);
    for (const [point, x, y] of [['center', -180, 680], ['top-center', -180, 980],
        ['left-center', 220, 680], ['right-center', -580, 680]]) {
        const { script } = generate(['--taskbar-anchor', point], ['--kdl', kdl]);
        const { addWindow, calls } = runtime(script);
        addWindow().toggle();
        assert.equal(calls[0].duration, 400);
        assert.deepEqual(xy(calls[0].animations[1].to), [x, y]);
    }
});
