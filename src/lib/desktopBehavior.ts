/**
 * 桌面端原生行为（V0.19.0）。
 *
 * 潮线是桌面应用，不该保留浏览器那一套操作习惯：
 *
 * 1. **右键菜单**：WebKitGTK（Linux）与 WebView2（Windows）都会在右键时弹出
 *    浏览器原生菜单（后退 / 前进 / 重新加载 / 查看源代码 / 复制链接地址……）。
 *    在文档级拦截 `contextmenu` 并阻止默认行为后，两者都不会再弹出系统菜单。
 * 2. **中键粘贴**：X11 桌面下中键会粘贴剪贴板主选择区，桌面应用里只会误粘内容。
 *
 * 关于文本选中：那是纯 CSS 的事，见 `src/styles/base.css` 的
 * 「桌面端原生行为」小节 —— 全局禁止，只在输入框等可编辑控件里放行。
 *
 * 这里刻意只在**捕获阶段**阻止默认行为，而不调用 `stopPropagation()`：
 * 这样应用自己将来要用右键菜单时，事件仍然照常冒泡到目标元素，
 * 只是不会再多出一个系统菜单。需要系统原生右键菜单的位置，
 * 可以在元素上标 `data-native-menu` 显式放行。
 */

/** 允许出现系统原生右键菜单的标记。 */
const NATIVE_MENU_ATTR = 'data-native-menu';

/** 文本可编辑区域的选择器：中键粘贴在这些区域内放行。 */
const EDITABLE_SELECTOR = 'input, textarea, [contenteditable]:not([contenteditable="false"])';

function isInside(target: EventTarget | null, selector: string): boolean {
  return target instanceof Element && target.closest(selector) !== null;
}

/**
 * 安装桌面端行为约束。在应用启动时调用一次。
 *
 * 重复调用是安全的：监听器会各自挂上，但效果一致。
 */
export function installDesktopBehavior(): void {
  document.addEventListener(
    'contextmenu',
    (event) => {
      if (isInside(event.target, `[${NATIVE_MENU_ATTR}]`)) return;
      event.preventDefault();
    },
    { capture: true },
  );

  document.addEventListener(
    'auxclick',
    (event) => {
      if (event.button !== 1) return;
      if (isInside(event.target, EDITABLE_SELECTOR)) return;
      event.preventDefault();
    },
    { capture: true },
  );
}
