/**
 * 日期选择:antd DatePicker 承载。
 *
 * 保留原有的字符串值契约(YYYY-MM-DD,空串=清空),内部与 dayjs 互转;
 * 周起始跟随 antd 中文语言包(周一起)。
 */
import { cloneElement, isValidElement, type ReactElement } from 'react';
import { DatePicker as AntdDatePicker } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { formatWeekday } from '@/lib/date';

interface DatePickerProps {
  value: string;
  onChange: (value: string) => void;
  ariaLabel: string;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}

export function DatePicker({
  value,
  onChange,
  ariaLabel,
  placeholder = '选择日期',
  disabled = false,
  className = '',
}: DatePickerProps) {
  const parsed = value ? dayjs(value) : null;
  const dayValue: Dayjs | null = parsed && parsed.isValid() ? parsed : null;

  return (
    <AntdDatePicker
      value={dayValue}
      onChange={(next: Dayjs | null) => onChange(next ? next.format('YYYY-MM-DD') : '')}
      format="YYYY-MM-DD"
      placeholder={placeholder}
      disabled={disabled}
      aria-label={ariaLabel}
      className={className}
      allowClear
    />
  );
}

interface MultiDatePickerProps {
  value: string[];
  onChange: (value: string[]) => void;
  ariaLabel: string;
  placeholder?: string;
  disabled?: boolean;
  /** 给日历里的单个日期单元格追加类名，例如把周末染成强调色 */
  cellClassName?: (dateKey: string) => string;
}

/**
 * 多日期选择:批量排班用。
 *
 * 同样是 YYYY-MM-DD 字符串数组(升序),内部与 dayjs 数组互转;
 * 标签显示「MM/DD 周几」,日历面板点一次选一个、再点一次取消。
 */
export function MultiDatePicker({
  value,
  onChange,
  ariaLabel,
  placeholder = '选择日期，可多选',
  disabled = false,
  cellClassName,
}: MultiDatePickerProps) {
  const dayValues = value.map((item) => dayjs(item)).filter((item) => item.isValid());

  return (
    <AntdDatePicker<Dayjs[]>
      multiple
      value={dayValues}
      onChange={(next) =>
        onChange((next ?? []).map((item) => item.format('YYYY-MM-DD')).sort())
      }
      format={(item) => `${item.format('MM/DD')} ${formatWeekday(item.format('YYYY-MM-DD'))}`}
      placeholder={placeholder}
      disabled={disabled}
      aria-label={ariaLabel}
      allowClear
      maxTagCount="responsive"
      cellRender={
        cellClassName
          ? (current, info) => {
              if (info.type !== 'date' || !dayjs.isDayjs(current)) return info.originNode;
              const extra = cellClassName(current.format('YYYY-MM-DD'));
              if (!extra || !isValidElement(info.originNode)) return info.originNode;
              const origin = info.originNode as ReactElement<{ className?: string }>;
              return cloneElement(origin, {
                className: `${origin.props.className ?? ''} ${extra}`.trim(),
              });
            }
          : undefined
      }
    />
  );
}
