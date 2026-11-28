/**
 * 轻提示:antd message 承载。
 *
 * uiStore.notify 仍是唯一入口(2.6s 自动移除),ToastStack 把新 toast 转发给
 * antd 的 message API 渲染,顶部居中的回执样式由 antd 主题统一。
 */
import { App as AntdApp } from 'antd';
import { useEffect, useRef } from 'react';
import { useUiStore } from '@/store/uiStore';

export function ToastStack() {
  const { message } = AntdApp.useApp();
  const toasts = useUiStore((state) => state.toasts);
  const shown = useRef(new Set<number>());

  useEffect(() => {
    for (const toast of toasts) {
      if (shown.current.has(toast.id)) continue;
      shown.current.add(toast.id);
      const type =
        toast.tone === 'success' ? 'success' : toast.tone === 'danger' ? 'error' : 'info';
      message.open({ type, content: toast.message, duration: 2.6 });
    }
    // store 到期自动移除,这里同步清理已展示集合
    for (const id of [...shown.current]) {
      if (!toasts.some((item) => item.id === id)) shown.current.delete(id);
    }
  }, [toasts, message]);

  return null;
}
