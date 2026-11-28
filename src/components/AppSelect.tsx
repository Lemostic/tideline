/**
 * 原生 select 的 antd 适配层。
 *
 * 迁移期桥:保持原生 select 的调用契约(value + onChange(e.target.value) +
 * <option> 子元素),底层渲染 antd Select。这样存量页面把标签名换掉即可,
 * 语义(空串选项、disabled 项、aria-label)不变。
 */
import { Children, isValidElement, type CSSProperties, type ReactNode } from 'react';
import { Select as AntdSelect } from 'antd';

interface OptionLike {
  value: string;
  label: ReactNode;
  disabled?: boolean;
}

function readOptions(children: ReactNode): OptionLike[] {
  const options: OptionLike[] = [];
  for (const child of Children.toArray(children)) {
    if (!isValidElement(child)) continue;
    const props = child.props as { value?: unknown; children?: ReactNode; disabled?: boolean };
    if (props.value === undefined) continue;
    options.push({
      value: String(props.value),
      label: props.children,
      disabled: props.disabled,
    });
  }
  return options;
}

interface AppSelectProps {
  value?: string | number;
  onChange: (event: { target: { value: string } }) => void;
  children: ReactNode;
  'aria-label'?: string;
  disabled?: boolean;
  className?: string;
  style?: CSSProperties;
  id?: string;
  title?: string;
}

export function AppSelect({
  value,
  onChange,
  children,
  className,
  style,
  disabled,
  ...rest
}: AppSelectProps) {
  const options = readOptions(children);
  // 原生 select 用空串表示"未选择",antd 里是 undefined + placeholder;
  // 占位文案取空串选项自己的文字,行为与原生一致
  const emptyOption = options.find((item) => item.value === '');
  const shown = value === '' || value === undefined ? undefined : String(value);

  return (
    <AntdSelect
      className={className}
      style={{ width: '100%', ...style }}
      value={shown}
      disabled={disabled}
      placeholder={emptyOption ? emptyOption.label : undefined}
      options={options}
      popupMatchSelectWidth={false}
      onChange={(next) => onChange({ target: { value: String(next) } })}
      {...rest}
    />
  );
}
