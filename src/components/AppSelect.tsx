/**
 * 原生 select 的 antd 适配层。
 *
 * 迁移期桥：保持原生 select 的调用契约（value + onChange(e.target.value) +
 * <option> 子元素），底层渲染 antd Select，存量页面换标签名即可。
 * 在旧契约之上扩展两种能力：
 * - multiple：value/onChange 走字符串数组，选中项收成标签，可整体清空；
 * - showSearch：按选项文本过滤（不区分大小写），children 是 ReactNode 也能搜。
 * 语义（空串选项、disabled 项、aria-label）在两种模式下保持一致。
 */
import { Children, isValidElement, type CSSProperties, type ReactNode } from 'react';
import { Select as AntdSelect } from 'antd';

interface OptionLike {
  value: string;
  label: ReactNode;
  /** 供 showSearch 匹配的纯文本 */
  search: string;
  disabled?: boolean;
}

function toText(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (isValidElement(node)) return toText(node.props.children as ReactNode);
  if (Array.isArray(node)) return node.map(toText).join('');
  return '';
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
      search: toText(props.children),
      disabled: props.disabled,
    });
  }
  return options;
}

interface AppSelectBaseProps {
  children: ReactNode;
  'aria-label'?: string;
  disabled?: boolean;
  className?: string;
  style?: CSSProperties;
  id?: string;
  title?: string;
  /** 覆盖占位文案；不传时沿用空串选项自己的文字（与原生 select 一致） */
  placeholder?: string;
}

export interface AppSelectSingleProps extends AppSelectBaseProps {
  multiple?: false;
  value?: string | number;
  onChange: (event: { target: { value: string } }) => void;
  showSearch?: boolean;
}

export interface AppSelectMultipleProps extends AppSelectBaseProps {
  multiple: true;
  value?: string[];
  onChange: (event: { target: { value: string[] } }) => void;
  showSearch?: boolean;
  /** 选中标签超出时折叠，'responsive' 按宽度自适应 */
  maxTagCount?: number | 'responsive';
}

export function AppSelect(props: AppSelectSingleProps | AppSelectMultipleProps) {
  const { children, className, style, disabled, placeholder, showSearch, ...rest } = props;
  const options = readOptions(children);

  const common = {
    className,
    style: { width: '100%', ...style },
    disabled,
    options,
    popupMatchSelectWidth: false,
    placeholder: placeholder ?? options.find((item) => item.value === '')?.label,
    // showSearch 按选项文本匹配：children 可能是富文本节点，专门存了一份纯文本
    ...(showSearch
      ? {
          showSearch: true,
          filterOption: (input: string, option?: { search?: string }) =>
            String(option?.search ?? '').toLowerCase().includes(input.trim().toLowerCase()),
        }
      : {}),
  };

  if (rest.multiple === true) {
    return (
      <AntdSelect
        {...common}
        mode="multiple"
        value={rest.value}
        maxTagCount={rest.maxTagCount ?? 'responsive'}
        allowClear={(rest.value?.length ?? 0) > 0}
        aria-label={rest['aria-label']}
        onChange={(next) =>
          rest.onChange({ target: { value: (next ?? []).map(String) } })
        }
      />
    );
  }

  // 原生 select 用空串表示「未选择」，antd 里是 undefined + placeholder
  const shown = rest.value === '' || rest.value === undefined ? undefined : String(rest.value);
  return (
    <AntdSelect
      {...common}
      value={shown}
      aria-label={rest['aria-label']}
      onChange={(next) => rest.onChange({ target: { value: String(next) } })}
    />
  );
}
