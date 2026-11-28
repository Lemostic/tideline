import { useEffect, useState } from 'react';
import { createForm } from '@formily/core';
import { Field, FormProvider } from '@formily/react';
import { FormItem, Input } from '@formily/antd-v5';
import { Button } from 'antd';
import { useNavigate } from 'react-router-dom';
import { Icon } from '@/components/Icon';
import { Modal } from '@/components/Modal';
import { BOARD_COLORS, type BoardColor } from '@/lib/types';
import { useAppStore } from '@/store/appStore';
import { useUiStore } from '@/store/uiStore';

const TITLE_MAX = 60;

interface BoardFormValues {
  title: string;
  color: BoardColor;
}

/** 主题色板:作为 Formily 自定义字段,直接接 value/onChange */
function ColorSwatches({
  value,
  onChange,
}: {
  value?: BoardColor;
  onChange?: (value: BoardColor) => void;
}) {
  return (
    <div className="color-picker">
      {BOARD_COLORS.map((item) => (
        <button
          key={item.key}
          type="button"
          className={`color-swatch${value === item.key ? ' active' : ''}`}
          style={{ background: item.value }}
          onClick={() => onChange?.(item.key)}
          aria-label={item.label}
          title={item.label}
        >
          {value === item.key ? <Icon name="check" size={13} /> : null}
        </button>
      ))}
    </div>
  );
}

/** 新建看板：标题 + 主题色。创建后自动带三条默认列表并跳转。表单由 Formily 管理。 */
export function NewBoardModal() {
  const open = useUiStore((state) => state.newBoardOpen);
  const close = useUiStore((state) => state.closeNewBoard);
  const createBoard = useAppStore((state) => state.createBoard);
  const navigate = useNavigate();
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState(() =>
    createForm<BoardFormValues>({ initialValues: { title: '', color: 'blue' } }),
  );

  // 每次打开都重建表单,不带出上一次的输入
  useEffect(() => {
    if (open) {
      setForm(createForm<BoardFormValues>({ initialValues: { title: '', color: 'blue' } }));
      setSubmitting(false);
    }
  }, [open]);

  if (!open) return null;

  const handleClose = () => {
    close();
  };

  const handleSubmit = async () => {
    setSubmitting(true);
    try {
      const values = await form.submit<BoardFormValues>();
      const board = await createBoard({
        title: values.title.trim().slice(0, TITLE_MAX),
        color: values.color,
      });
      close();
      navigate(`/board/${board.id}`);
    } catch {
      // 校验失败由 Formily 在字段旁提示;接口失败留给全局错误条
      if (!form.invalid) throw new Error('创建失败');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <FormProvider form={form}>
      <Modal
        title="新建看板"
        subtitle="看板是任务的容器，创建后会自动带「待办 / 进行中 / 已完成」三条列表。"
        onClose={handleClose}
        footer={
          <>
            <Button type="text" onClick={handleClose}>
              取消
            </Button>
            <Button type="primary" loading={submitting} onClick={() => void handleSubmit()}>
              创建看板
            </Button>
          </>
        }
      >
        <Field
          name="title"
          title="看板名称"
          required
          decorator={[FormItem]}
          component={[
            Input,
            { placeholder: '例如：产品发布 · V0.2', maxLength: TITLE_MAX, onPressEnter: () => void handleSubmit() },
          ]}
        />
        <Field
          name="color"
          title="主题色"
          decorator={[FormItem]}
          initialValue="blue"
          component={[ColorSwatches]}
          description="主题色会显示在看板封面和列表左侧。"
        />
      </Modal>
    </FormProvider>
  );
}
