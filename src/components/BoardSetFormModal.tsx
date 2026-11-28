import { useMemo, useState } from 'react';
import { createForm } from '@formily/core';
import { Field, FormProvider } from '@formily/react';
import { FormItem, Input } from '@formily/antd-v5';
import { Button, Checkbox } from 'antd';
import { Modal } from '@/components/Modal';
import { boardColorValue, type Board, type BoardSet } from '@/lib/types';

interface BoardSetFormValues {
  title: string;
  description: string;
  boardIds: string[];
}

/** 成员看板多选:作为 Formily 自定义字段,直接接 value/onChange */
function BoardCheckGrid({
  value,
  onChange,
  boards,
}: {
  value?: string[];
  onChange?: (value: string[]) => void;
  boards: Board[];
}) {
  const toggleBoard = (id: string) => {
    const prev = value ?? [];
    onChange?.(prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]);
  };

  return (
    <div className="set-form-boards">
      {boards.map((board) => {
        const checked = (value ?? []).includes(board.id);
        return (
          <label key={board.id} className={`set-form-board${checked ? ' is-checked' : ''}`}>
            <Checkbox checked={checked} onChange={() => toggleBoard(board.id)} />
            <span className="set-form-board-dot" style={{ background: boardColorValue(board.color) }} />
            <span className="set-form-board-title">{board.title}</span>
          </label>
        );
      })}
    </div>
  );
}

/** 新建 / 编辑看板集：标题、描述、成员看板多选。表单由 Formily 管理。 */
export function BoardSetFormModal({
  open,
  mode,
  initial,
  boards,
  onClose,
  onSubmit,
}: BoardSetFormModalProps) {
  const [busy, setBusy] = useState(false);

  const initialKey = `${open}|${initial?.id ?? 'new'}`;
  const form = useMemo(
    () =>
      createForm<BoardSetFormValues>({
        initialValues: {
          title: initial?.title ?? '',
          description: initial?.description ?? '',
          boardIds: initial?.boardIds.filter((id) => boards.some((board) => board.id === id)) ?? [],
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [initialKey],
  );

  if (!open) return null;

  const handleSubmit = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const values = await form.submit<BoardSetFormValues>();
      await onSubmit({
        title: values.title.trim(),
        description: values.description.trim(),
        boardIds: values.boardIds,
      });
    } catch (reason) {
      // 空看板集/标题缺失的校验失败由 Formily 在字段旁提示
      if (!form.invalid) throw reason;
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormProvider form={form}>
      <Modal
        title={mode === 'create' ? '新建看板集' : '编辑看板集'}
        subtitle="看板集会把这些看板的任务汇总到一张表里"
        onClose={() => (busy ? undefined : onClose())}
        width="wide"
        footer={
          <>
            <Button type="text" onClick={onClose} disabled={busy}>
              取消
            </Button>
            <Button type="primary" loading={busy} onClick={() => void handleSubmit()}>
              保存看板集
            </Button>
          </>
        }
      >
        <Field
          name="title"
          title="看板集名称"
          required
          decorator={[FormItem]}
          component={[
            Input,
            { placeholder: '比如：产品线总览', maxLength: 60, 'aria-label': '看板集名称' },
          ]}
        />
        <Field
          name="description"
          title="描述"
          decorator={[FormItem]}
          component={[
            Input.TextArea,
            { placeholder: '这个看板集用来关注什么？', maxLength: 200, 'aria-label': '看板集描述', autoSize: { minRows: 3, maxRows: 6 } },
          ]}
        />
        <Field
          name="boardIds"
          title={`包含看板`}
          required
          decorator={[FormItem]}
          validator={[{ required: true, message: '请至少选择一个看板' }]}
          component={[BoardCheckGrid, { boards }]}
        />
      </Modal>
    </FormProvider>
  );
}

interface BoardSetFormModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  initial?: BoardSet | null;
  boards: Board[];
  onClose: () => void;
  onSubmit: (input: {
    title: string;
    description: string;
    boardIds: string[];
  }) => Promise<void>;
}
