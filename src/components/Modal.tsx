/**
 * 通用弹窗:antd Modal 的薄封装。
 *
 * 保留原有 API(title/subtitle/footer/onClose/width),调用方不改;
 * Esc 关闭、点击遮罩关闭、焦点管理交给 antd。subtitle 作为标题下的一行说明。
 */
import { Empty, Modal as AntdModal } from 'antd';
import type { ReactNode } from 'react';

interface ModalProps {
  title: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  onClose: () => void;
  width?: 'normal' | 'wide';
}

export function Modal({ title, subtitle, children, footer, onClose, width = 'normal' }: ModalProps) {
  return (
    <AntdModal
      open
      centered
      onCancel={onClose}
      width={width === 'wide' ? 720 : 460}
      footer={footer}
      title={
        subtitle ? (
          <div className="modal-head-text">
            <h2 className="modal-title">{title}</h2>
            <p className="modal-sub">{subtitle}</p>
          </div>
        ) : (
          title
        )
      }
    >
      {children}
    </AntdModal>
  );
}

interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
}

/** 空态:antd Empty 承载,保留原有的图标/标题/说明/动作插槽 */
export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <Empty
      image={icon ? <span className="empty-icon">{icon}</span> : undefined}
      style={{ padding: '28px 0' }}
      description={
        <>
          <div className="empty-title">{title}</div>
          {description ? <div className="empty-sub">{description}</div> : null}
        </>
      }
    >
      {action}
    </Empty>
  );
}
