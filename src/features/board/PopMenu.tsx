import { Dropdown } from 'antd';
import type { MenuProps } from 'antd';
import type { ReactNode } from 'react';
import { Icon, type IconName } from '@/components/Icon';

export type PopMenuEntry =
  | { kind: 'sep' }
  | {
      kind: 'item';
      label: string;
      icon?: IconName;
      danger?: boolean;
      onSelect: () => void;
    };

interface PopMenuProps {
  entries: PopMenuEntry[];
  ariaLabel: string;
  trigger?: ReactNode;
  align?: 'left' | 'right';
}

/**
 * 下拉菜单:antd Dropdown 承载,保留 entries 声明式 API;
 * 选择菜单项后由 antd 负责关闭浮层,再执行动作。
 */
export function PopMenu({ entries, ariaLabel, trigger, align = 'right' }: PopMenuProps) {
  const items: MenuProps['items'] = entries.map((entry, index) =>
    entry.kind === 'sep'
      ? { type: 'divider', key: `sep-${index}` }
      : {
          key: entry.label,
          label: entry.label,
          icon: entry.icon ? <Icon name={entry.icon} size={14} /> : undefined,
          danger: entry.danger,
        },
  );

  const onMenuClick: MenuProps['onClick'] = ({ key }) => {
    const entry = entries.find((item) => item.kind === 'item' && item.label === key);
    if (entry && entry.kind === 'item') entry.onSelect();
  };

  return (
    <Dropdown
      menu={{ items, onClick: onMenuClick }}
      trigger={['click']}
      placement={align === 'right' ? 'bottomRight' : 'bottomLeft'}
    >
      <button type="button" className="btn btn-icon" aria-label={ariaLabel} title={ariaLabel}>
        {trigger ?? <Icon name="more" size={16} />}
      </button>
    </Dropdown>
  );
}
