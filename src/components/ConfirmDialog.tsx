/**
 * 应用内确认框:antd Modal 承载。
 *
 * 取代浏览器原生 window.confirm:给出标题、后果说明和关键细节;
 * 危险操作的确认按钮用 danger 色,并让取消按钮拿默认焦点,避免误按 Enter。
 */
import { Modal } from 'antd';
import { useUiStore } from '@/store/uiStore';

export function ConfirmDialog() {
  const confirm = useUiStore((state) => state.confirm);
  const settleConfirm = useUiStore((state) => state.settleConfirm);
  const isDanger = confirm?.tone === 'danger';

  return (
    <Modal
      open={!!confirm}
      centered
      width={400}
      onCancel={() => settleConfirm(false)}
      onOk={() => settleConfirm(true)}
      okText={confirm?.confirmLabel ?? '确认'}
      cancelText={confirm?.cancelLabel ?? '取消'}
      okButtonProps={{ danger: isDanger, autoFocus: !isDanger }}
      cancelButtonProps={{ autoFocus: isDanger }}
      maskClosable
    >
      {confirm?.description ? <p className="confirm-desc">{confirm.description}</p> : null}
      {confirm?.details && confirm.details.length > 0 ? (
        <ul className="confirm-details">
          {confirm.details.map((detail) => (
            <li key={detail}>{detail}</li>
          ))}
        </ul>
      ) : null}
    </Modal>
  );
}
