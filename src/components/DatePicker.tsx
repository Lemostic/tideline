/**
 * 日期选择:antd DatePicker 承载。
 *
 * 保留原有的字符串值契约(YYYY-MM-DD,空串=清空),内部与 dayjs 互转;
 * 周起始跟随 antd 中文语言包(周一起)。
 */
import { DatePicker as AntdDatePicker } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';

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
