import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {runInNewContext} from 'node:vm';

const code = readFileSync(new URL('../dist/scene.js', import.meta.url), 'utf8');
const api = {};
runInNewContext(code, api);

test('harbour solar periods follow Hong Kong civil time in summer and winter', () => {
  const at = value => api.naiwaSolarPeriod(new Date(value));
  const summer = at('2026-06-21T06:59:00+08:00');
  const winter = at('2026-12-21T06:59:00+08:00');
  assert.ok(summer.sunrise < winter.sunrise && summer.sunset > winter.sunset);
  assert.equal(summer.period, 'light');
  assert.equal(winter.period, 'dawn');
  assert.equal(at('2026-06-21T11:05:00Z').period, 'dusk');
  assert.equal(at('2026-06-21T12:30:00Z').period, 'dark');
});

test('holiday flags advance at Hong Kong midnight and a birthday is opt-in', () => {
  const calendar = (value, birthday = '') => api.naiwaCalendar(new Date(value), birthday);
  assert.equal(calendar('2026-12-23T16:00:00Z').snow, true);
  assert.equal(calendar('2026-12-31T15:59:51Z').countdown, 9);
  assert.equal(calendar('2026-12-31T16:00:00Z').fireworks, true);
  assert.equal(calendar('2026-02-17T03:00:00Z').fireworks, true);
  assert.equal(calendar('2027-02-06T02:00:00Z').fireworks, true);
  assert.equal(calendar('2027-02-09T02:00:00Z').fireworks, false);
  assert.equal(calendar('2027-03-04T18:00:00Z').birthday, false);
  assert.equal(calendar('2027-03-04T18:00:00Z', '03-05').birthday, true);
});

function stage(stage) {
  class Element extends EventTarget {
    children = [];
    style = {setProperty() {}};
    append(child) { this.children.push(child); }
    setAttribute(name, value) { this[name] = value; }
  }
  const page = new Element(), root = {dataset:{stage}};
  const document = Object.assign(new EventTarget(), {
    documentElement: root, createElement: () => new Element()
  });
  const window = Object.assign(new EventTarget(), {setTimeout: () => 1});
  const env = {window, document, clearTimeout() {}, performance, CustomEvent};
  runInNewContext(code, env);
  const draw = new Proxy({}, {get: () => () => ({addColorStop() {}})});
  const scene = env.createNaiwaScene(draw, {closest: () => page});
  scene.fit(1672, 941, 0, 0, 1);
  const [layer, speech] = page.children;
  const click = index => layer.children[index].dispatchEvent(new Event('click'));
  return {layer, scene, speech, root, window, click};
}

test('phase one provides the frog but no hidden blog navigation', () => {
  const {layer, scene, speech, click} = stage('1');
  assert.equal(layer.children.length, 1);
  click(0);
  assert.ok(speech.textContent);
  scene.paint(.44, true);
  click(0);
  scene.paint(1.3, false);
  click(0);
  assert.match(speech.textContent, /好痒/);
  scene.paint(2, false);
});

test('extended hotspots, weather, pause, and portrait cropping', () => {
  const {layer, scene, root, window, click} = stage('2');
  assert.equal(layer.children.length, 5);
  let articles = 0;
  window.addEventListener('naiwa:coffee', () => articles++);
  click(1);
  assert.equal(articles, 1);
  click(2);
  assert.ok(scene.wheel(1) > 0);
  assert.equal(scene.wheel(4), 0);
  click(3);
  click(4);
  window.dispatchEvent(new CustomEvent('naiwa:weather', {detail:{condition:'thunder'}}));
  assert.equal(root.dataset.sky, 'thunder');
  scene.paint(.4, false);
  scene.pause(true);
  click(2);
  assert.equal(scene.wheel(.6), 0);
  scene.fit(390, 620, -675, 0, .66);
  assert.equal(layer.children[0].hidden, false);
  assert.equal(layer.children[1].hidden, false);
  assert.equal(layer.children[3].hidden, true);
});
