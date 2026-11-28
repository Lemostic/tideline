import { useMemo, useState } from 'react';
import { createForm } from '@formily/core';
import { Field, FormProvider } from '@formily/react';
import { FormItem, Input, Select } from '@formily/antd-v5';
import { Button, DatePicker as AntdDatePicker, Slider } from 'antd';
import dayjs from 'dayjs';
import { Modal } from '@/components/Modal';
import { descendantGoalIds } from '@/lib/goals';
import type { Goal, GoalScope, GoalStatus } from '@/lib/types';

const SCOPE_OPTIONS: Array<{ key: GoalScope; label: string }> = [
  { key: 'company', label: '公司' },
  { key: 'team', label: '团队' },
  { key: 'personal', label: '个人' },
];

const STATUS_OPTIONS: Array<{ key: GoalStatus; label: string }> = [
  { key: 'active', label: '进行中' },
  { key: 'completed', label: '已达成' },
  { key: 'archived', label: '已归档' },
];

interface GoalFormValues {
  title: string;
  description: string;
  scope: GoalScope;
  status: GoalStatus;
  startDate: string;
  dueDate: string;
  manualProgress: number;
  parent: string;
}

/** Formily 字段与字符串日期契约(YYYY-MM-DD / 空串)的桥接 */
function StrDateInput({
  value,
  onChange,
  ...rest
}: {
  value?: string;
  onChange?: (value: string) => void;
  'aria-label'?: string;
}) {
  const parsed = value ? dayjs(value) : null;
  return (
    <AntdDatePicker
      {...rest}
      value={parsed && parsed.isValid() ? parsed : null}
      onChange={(next, _dateString) => {
        void _dateString;
        onChange?.(next ? next.format('YYYY-MM-DD') : '');
      }}
      format="YYYY-MM-DD"
      allowClear
      style={{ width: '100%' }}
    />
  );
}

interface GoalFormModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  initial?: Goal | null;
  /** 新建子目标时预填的父目标 */
  parentId?: string | null;
  goals: Goal[];
  onClose: () => void;
  onSubmit: (input: {
    title: string;
    description: string;
    scope: GoalScope;
    status: GoalStatus;
    startDate: string | null;
    dueDate: string | null;
    manualProgress: number;
    parentId: string | null;
  }) => Promise<void>;
}

interface ParentOption {
  goal: Goal;
  depth: number;
  disabled: boolean;
}

/** 新建 / 编辑目标：层级、周期、状态与手动进度。表单由 Formily 管理。 */
export function GoalFormModal({
  open,
  mode,
  initial,
  parentId,
  goals,
  onClose,
  onSubmit,
}: GoalFormModalProps) {
  const [busy, setBusy] = useState(false);

  const initialKey = `${open}|${initial?.id ?? 'new'}|${parentId ?? ''}`;
  const form = useMemo(
    () =>
      createForm<GoalFormValues>({
        initialValues: {
          title: initial?.title ?? '',
          description: initial?.description ?? '',
          scope: initial?.scope ?? 'team',
          status: initial?.status ?? 'active',
          startDate: initial?.startDate ?? '',
          dueDate: initial?.dueDate ?? '',
          manualProgress: initial?.manualProgress ?? 0,
          parent: initial?.parentId ?? parentId ?? '',
        },
      }),
    // 打开/切换目标/预填父目标时重建表单
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [initialKey],
  );

  const parentOptions = useMemo<ParentOption[]>(() => {
    const invalidIds = initial ? descendantGoalIds(initial.id, goals) : new Set<string>();
    if (initial) invalidIds.add(initial.id);
    const options: ParentOption[] = [];

    const walk = (parentIdValue: string | null, depth: number) => {
      goals
        .filter((goal) => goal.parentId === parentIdValue)
        .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id))
        .forEach((goal) => {
          options.push({ goal, depth, disabled: invalidIds.has(goal.id) });
          walk(goal.id, depth + 1);
        });
    };
    // 包含父目标已被删除的孤儿目标，避免它们在选择器里消失。
    const roots = goals.filter(
      (goal) => goal.parentId === null || !goals.some((item) => item.id === goal.parentId),
    );
    roots
      .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id))
      .forEach((goal) => {
        options.push({ goal, depth: 0, disabled: invalidIds.has(goal.id) });
        walk(goal.id, 1);
      });
    return options;
  }, [goals, initial]);

  if (!open) return null;

  const handleSubmit = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const values = await form.submit<GoalFormValues>();
      await onSubmit({
        title: values.title.trim(),
        description: values.description.trim(),
        scope: values.scope,
        status: values.status,
        startDate: values.startDate || null,
        dueDate: values.dueDate || null,
        manualProgress: values.manualProgress,
        parentId: values.parent || null,
      });
    } catch (reason) {
      if (!form.invalid) throw reason;
      // 校验失败由 Formily 在字段旁提示
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormProvider form={form}>
      <Modal
        title={mode === 'create' ? (initial?.parentId ?? parentId ? '新建子目标' : '新建目标') : '编辑目标'}
        subtitle="目标可以关联任务，进度会按任务完成度自动回写"
        onClose={() => (busy ? undefined : onClose())}
        width="wide"
        footer={
          <>
            <Button type="text" onClick={onClose} disabled={busy}>
              取消
            </Button>
            <Button type="primary" loading={busy} onClick={() => void handleSubmit()}>
              保存目标
            </Button>
          </>
        }
      >
        <Field
          name="title"
          title="目标名称"
          required
          decorator={[FormItem]}
          component={[
            Input,
            { placeholder: '比如：Q4 完成产品 1.0 发布', maxLength: 80, 'aria-label': '目标名称' },
          ]}
        />
        <Field
          name="description"
          title="描述"
          decorator={[FormItem]}
          component={[
            Input.TextArea,
            { placeholder: '目标背景、成功标准或关键结果', maxLength: 240, 'aria-label': '目标描述', autoSize: { minRows: 3, maxRows: 6 } },
          ]}
        />
        <Field
          name="scope"
          title="层级"
          decorator={[FormItem]}
          component={[Select, { options: SCOPE_OPTIONS.map(({ key, label }) => ({ value: key, label })), 'aria-label': '目标层级' }]}
        />
        <Field
          name="status"
          title="状态"
          decorator={[FormItem]}
          component={[Select, { options: STATUS_OPTIONS.map(({ key, label }) => ({ value: key, label })), 'aria-label': '目标状态' }]}
        />
        <Field
          name="startDate"
          title="开始日期"
          decorator={[FormItem]}
          component={[StrDateInput, { 'aria-label': '目标开始日期' }]}
        />
        <Field
          name="dueDate"
          title="截止日期"
          decorator={[FormItem]}
          component={[StrDateInput, { 'aria-label': '目标截止日期' }]}
        />
        <Field
          name="parent"
          title="父目标（可选）"
          decorator={[FormItem]}
          component={[
            Select,
            {
              allowClear: true,
              placeholder: '无（顶层目标）',
              'aria-label': '父目标',
              options: [
                { value: '', label: '无（顶层目标）' },
                ...parentOptions.map(({ goal, depth, disabled }) => ({
                  value: goal.id,
                  disabled,
                  label: `${'　'.repeat(depth)}${depth > 0 ? '└ ' : ''}${goal.title}`,
                })),
              ],
            },
          ]}
        />
        <Field
          name="manualProgress"
          title="手动进度"
          decorator={[FormItem]}
          description="有子目标或关联任务时，进度会自动计算并覆盖手动值"
          component={[Slider, { min: 0, max: 100, step: 5, style: { margin: '8px 4px' }, tooltip: { formatter: (value?: number) => `${value ?? 0}%` }, 'aria-label': '手动进度' }]}
        />
      </Modal>
    </FormProvider>
  );
}

/** 目标状态徽标 */
export function goalStatusLabel(status: GoalStatus): string {
  return STATUS_OPTIONS.find((item) => item.key === status)?.label ?? '进行中';
}

export function goalScopeLabel(scope: GoalScope): string {
  return SCOPE_OPTIONS.find((item) => item.key === scope)?.label ?? '团队';
}
