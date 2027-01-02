import test from "node:test";
import assert from "node:assert/strict";
import { fitBounds, logicalBounds, placeWidget } from "../src/lib/windowGeometry.ts";

const primary = {
  position: { x: 0, y: 0 }, size: { width: 1920, height: 1080 }, scaleFactor: 1,
  workArea: { position: { x: 0, y: 0 }, size: { width: 1920, height: 1040 } },
};
const left = {
  position: { x: -2560, y: -500 }, size: { width: 2560, height: 1440 }, scaleFactor: 1.5,
  workArea: { position: { x: -2480, y: -460 }, size: { width: 2480, height: 1400 } },
};
const displays = [primary, left];
const box = (x, y) => ({ x, y, width: 360, height: 500 });
const snap = (x, y, peers=[]) => fitBounds(box(x,y), displays, "widget", true, peers);
const pos = ({x,y}) => [x,y];

test("window snapping uses work area and does not mutate the size or the saved position on restore", () => {
  assert.deepEqual(pos(snap(12, 11)), [0,0]);
  assert.deepEqual(pos(snap(13, 13)), [13,13]);
  assert.deepEqual(pos(snap(1552, 533)), [1560,540]);
  assert.deepEqual(pos(fitBounds(box(8, 9), displays, "widget")), [8,9]);
  assert.deepEqual(pos(fitBounds(box(1565, 551), displays, "widget")), [1560,540]);
});

test("an adjacent widget aligns both edges, but distant or overlapping ones are ignored", () => {
  const peers=[box(450, 30)];
  assert.deepEqual(pos(snap(818, 26, peers)), [810,30]);
  assert.deepEqual(pos(snap(94, 39, peers)), [90,30]);
  assert.deepEqual(pos(snap(455, 533, peers)), [450,530]);
  assert.deepEqual(pos(snap(455, 149, peers)), [455,149]);
  assert.deepEqual(pos(snap(447, 25, [box(80, 540)])), [447,25]);
  assert.deepEqual(pos(snap(821, 31, [box(472, 30), ...peers])), [832,30]);
});

test("DPI, negative coordinates and screen removal keep the widget accessible", () => {
  const snapped = snap(-2463,-443);
  assert.deepEqual(snapped, {x:-2480,y:-460,width:540,height:750,scale:1.5});
  assert.deepEqual(fitBounds(logicalBounds(snapped),displays,"widget"), snapped);
  assert.deepEqual(fitBounds(logicalBounds(snapped),[primary],"widget"), {...box(0,0),scale:1});
  const migrated = fitBounds({ ...box(-130, 100), scale:1.5 }, displays, "widget");
  assert.deepEqual(migrated, {...box(0,100),scale:1});
  const restored = fitBounds({ ...box(-200, 100), scale:1 }, displays, "widget");
  assert.equal(restored.x,-540);
  assert.equal(restored.scale,1.5);
});

test("full mode respects its own minimum size and clamps to the monitor", () => {
  const small = fitBounds({x:0,y:20,width:100,height:100}, displays, "full");
  assert.deepEqual(small,{x:0,y:20,width:660,height:440,scale:1});
  assert.deepEqual(fitBounds({x:100,y:500,width:2500,height:2500}, [primary],"full"),
    {x:0,y:0,width:1920,height:1040,scale:1});
});

test("new windows avoid existing widgets and retain logical size on another scale", () => {
  const size={width:360,height:500};
  const near=placeWidget(box(0,0),size,displays,[],1);
  assert.deepEqual(pos(near),[360,0]);
  const other=placeWidget(box(0,0),size,displays,[near],2);
  assert.deepEqual(pos(other),[0,500]);
  const hidpi=placeWidget({...box(-2480,-460),scale:1.5},size,displays,[],1);
  assert.deepEqual(hidpi,{...box(-1940,-460),scale:1.5});
  const cascade=placeWidget(box(0,0),size,[primary],[{x:0,y:0,width:1920,height:1080}],1);
  assert.deepEqual(pos(cascade),[32,32]);
});
