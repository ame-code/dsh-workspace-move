/**
 * issue #5 的回归测试：窗口较矮时，移动对话框以前会在面板的 max-height 处被裁掉，
 * 又没有滚动条，底部的“移动”按钮点不到。现在字段放在标题与固定页脚之间的滚动
 * 主体（dshwm-body）里。
 *
 * 按浏览器模块加载器的方式在 VM 里加载构建好的客户端 bundle，并用极小的 React
 * 替身取出渲染结构：面板的直接子节点只能是标题、滚动主体和固定页脚，滚动主体
 * 还要带上可滚动的样式契约。
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const source = readFileSync(join(root, "lib", "client.js"), "utf8");

let registered;
vm.runInNewContext(source, {
  window: { __ModuleLoader__: { load: (entry) => (registered = entry) } },
  console
});
if (registered === undefined) throw new Error("bundle did not call __ModuleLoader__.load");

const react = {
  createElement: (type, props, ...children) => ({ type, props, children }),
  useCallback: (fn) => fn,
  useEffect: () => {},
  useRef: (value) => ({ current: value }),
  useState: (value) => [value, () => {}]
};
const exports = registered.factory((name) => {
  if (name === "react" || name === "react/jsx-runtime") return react;
  throw new Error(`bundle requested an unexpected module: ${name}`);
});

const menus = [];
let dialog;
const ctx = {
  effect: (fn) => {
    fn();
    return () => {};
  },
  locale: {
    register: () => () => {},
    bind: () => (key) => `workspaceMove.${key}`
  },
  slots: {
    inject: (name, callback) => {
      callback();
      return () => {};
    },
    register: (declaration, component) => {
      if (declaration.name === "shell.overlay") dialog = component;
      return () => {};
    }
  },
  contextMenus: {
    register: (input) => {
      menus.push(input);
      return () => {};
    },
    notify: () => {}
  }
};

exports.apply(ctx);

const move = menus.find((menu) => menu.id === "workspace-move.move");
assert.ok(move, "workspace-move.move menu is registered");
const [entry] = move.resolve({ workspaceId: "ws-1", path: "E:\\work\\proj" });
entry.run();
assert.equal(typeof dialog, "function", "opening the dialog registers the overlay component");
const element = dialog();
assert.equal(typeof element.type, "function", "the overlay renders the dialog component");
const rendered = element.type(element.props);

const classesOf = (node) => (typeof node?.props?.className === "string" ? node.props.className.split(/\s+/) : []);
const walk = (node, visit) => {
  if (node === null || node === undefined || node === false) return;
  if (Array.isArray(node)) {
    for (const child of node) walk(child, visit);
    return;
  }
  if (typeof node !== "object") return;
  visit(node);
  for (const child of node.children ?? []) walk(child, visit);
};
const panel = (() => {
  let found;
  walk(rendered, (node) => {
    if (classesOf(node).includes("dshwm-panel")) found = node;
  });
  return found;
})();
assert.ok(panel, "dialog panel is rendered");

const panelChildren = panel.children.filter(Boolean);
assert.deepEqual(
  panelChildren.map((node) => node.props.className),
  ["dshwm-title", "dshwm-body", "dshwm-footer"],
  "panel direct children are the fixed title, the scroll body and the fixed footer"
);
const body = panelChildren[1];
assert.ok(
  body.children.some((node) => classesOf(node).includes("dshwm-field")),
  "the scroll body holds the dialog fields"
);
assert.ok(
  !body.children.some((node) => classesOf(node).includes("dshwm-button")),
  "action buttons are not inside the scroll body"
);
let confirm;
walk(panelChildren[2], (node) => {
  if (classesOf(node).includes("dshwm-primary")) confirm = node;
});
assert.ok(confirm, "the move button lives in the fixed footer");
assert.match(String(confirm.children.join("")), /dialog\.confirm/, "the move button is labelled");

const bodyRule = source.match(/\.dshwm-body\{([^}]*)\}/)?.[1] ?? "";
assert.match(bodyRule, /overflow-y:\s*auto/, "the dialog body scrolls vertically");
assert.match(bodyRule, /min-height:\s*0/, "the flex child may shrink below its content height");
assert.match(bodyRule, /flex:\s*1 1 auto/, "the dialog body fills the bounded panel");
assert.match(source.match(/\.dshwm-panel\{([^}]*)\}/)?.[1] ?? "", /max-height:\s*calc\(100vh - 96px\)/);

console.log("client layout contract ok");
