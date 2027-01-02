import { test } from "node:test";
import assert from "node:assert/strict";
import { readLayout, readAppearance, widgetBackground, defaults } from "../src/lib/appearance.ts";

test("已有布局正常恢复，损坏的偏好回落到默认值", () => {
  for (const value of ["standard","agenda","minimal","countdown"]) assert.equal(readLayout(value), value);
  for (const value of [null,"__proto__","constructor",""]) assert.equal(readLayout(value), "standard");
  for (const value of [null,"null","{","42","{}"]) assert.deepEqual(readAppearance(value), defaults);
  const prefs = readAppearance(JSON.stringify({surface:["clear"], font:"toString", accent:"red",
    size:100, radius:-1, idleOpacity:1, weight:999, snap:false, locked:"true"}));
  assert.deepEqual(prefs, {...defaults, size:19, radius:0, idleOpacity:25, snap:false});
});

test("全透明不残留底色，纯色使用自定义透明度，背景图限定为本机缩略图", () => {
  assert.equal(widgetBackground({...defaults, surface:"clear"}, true, 1), "transparent");
  assert.equal(widgetBackground({...defaults, surface:"solid", background:"#abcdef"}, false, .5), "#abcdef80");
  const prefs = readAppearance(JSON.stringify({surface:"photo", photo:"https://example.com/image.png"}));
  assert.equal(prefs.surface, "plain");
  assert.equal(prefs.photo, "");
  const local = {...defaults, surface:"photo", photo:"data:image/webp;base64,AAAA"};
  assert.deepEqual(readAppearance(JSON.stringify(local)), local);
  assert.ok(widgetBackground(local, true, .8).includes(local.photo));
});
