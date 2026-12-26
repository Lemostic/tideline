import { Fragment, useLayoutEffect, useRef, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { BrandMark, Icon, type IconName } from '@/components/Icon';
import { dueBucket } from '@/lib/date';
import { useSnapshot } from '@/store/appStore';

interface NavEntry {
  to: string;
  label: string;
  icon: IconName;
  end?: boolean;
}

interface NavGroup {
  label: string;
  entries: NavEntry[];
}

/**
 * 主导航分三组：每天进出的「日常」、围绕看板的视图与项目台账「看板与项目」、
 * 用来产出新看板的「工具」。组标题画在同一个 .nav 里，活动滑块跨组时连续滑动。
 */
const NAV_GROUPS: NavGroup[] = [
  {
    label: '日常',
    entries: [
      { to: '/', label: '工作台', icon: 'home', end: true },
      { to: '/cockpit', label: '驾驶舱', icon: 'compass' },
      { to: '/tasks', label: '我的任务', icon: 'check-circle' },
      { to: '/inbox', label: '收件箱', icon: 'inbox' },
    ],
  },
  {
    label: '看板与项目',
    entries: [
      { to: '/boards', label: '看板', icon: 'layout-grid' },
      { to: '/timeline', label: '时间线', icon: 'gantt' },
      { to: '/board-sets', label: '看板集', icon: 'layers' },
      { to: '/dashboard', label: '仪表盘', icon: 'chart' },
      { to: '/goals', label: '目标', icon: 'target' },
      { to: '/team', label: '项目管理', icon: 'users' },
    ],
  },
  {
    label: '工具',
    entries: [
      { to: '/templates', label: '模板中心', icon: 'copy' },
      { to: '/requirements', label: '需求拆解', icon: 'file-text' },
      { to: '/import', label: '导入看板', icon: 'download' },
    ],
  },
];

/**
 * 活动高亮滑块的位置：量出 .nav-item.active 在 .nav 里的偏移。
 * 布局提交后测量（避免首帧闪烁），路由切换与容器尺寸变化都重测。
 */
function useNavIndicator(navRef: React.RefObject<HTMLElement | null>) {
  const [box, setBox] = useState<{ top: number; height: number } | null>(null);
  const { pathname } = useLocation();

  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const measure = () => {
      const active = nav.querySelector<HTMLElement>('.nav-item.active');
      setBox(
        active ? { top: active.offsetTop, height: active.offsetHeight } : null,
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(nav);
    return () => observer.disconnect();
  }, [navRef, pathname]);

  return box;
}

export function Sidebar() {
  const snapshot = useSnapshot();
  const overdueCount = snapshot.cards.filter(
    (card) => !card.completed && dueBucket(card.dueDate) === 'overdue',
  ).length;
  const inboxCount = snapshot.inbox.length;
  const navRef = useRef<HTMLElement>(null);
  const indicator = useNavIndicator(navRef);

  return (
    <aside className="sidebar">
      <div className="sidebar-brand">
        <div className="brand-mark">
          <BrandMark size={19} />
        </div>
        <div className="brand-text">
          <span className="brand-name">潮线</span>
          <span className="brand-sub">tideline</span>
        </div>
      </div>

      <nav ref={navRef} className="nav" aria-label="主导航">
        {/*
          活动高亮滑块：挂在 nav 顶部（画在条目后面），路由切换时
          以弹簧缓动滑到新 active 项的位置，而不是旧位置熄灭、新位置点亮。
        */}
        <span
          className="nav-indicator"
          aria-hidden="true"
          style={
            indicator
              ? {
                  transform: `translateY(${indicator.top}px)`,
                  height: `${indicator.height}px`,
                  opacity: 1,
                }
              : { opacity: 0 }
          }
        />
        {NAV_GROUPS.map((group) => (
          <Fragment key={group.label}>
            <div className="sidebar-section">{group.label}</div>
            {group.entries.map((entry) => (
              <NavLink
                key={entry.to}
                to={entry.to}
                end={entry.end}
                className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}
                title={entry.label}
              >
                <span className="nav-icon">
                  <Icon name={entry.icon} size={17} />
                </span>
                <span className="nav-label">{entry.label}</span>
                {entry.to === '/tasks' && overdueCount > 0 ? (
                  <span className="nav-count">{overdueCount > 99 ? '99+' : overdueCount}</span>
                ) : null}
                {entry.to === '/inbox' && inboxCount > 0 ? (
                  <span className="nav-meta">{inboxCount}</span>
                ) : null}
              </NavLink>
            ))}
          </Fragment>
        ))}
      </nav>

      <div className="sidebar-footer">
        <NavLink
          to="/trash"
          className={({ isActive }) => `sidebar-utility-link${isActive ? ' is-active' : ''}`}
          title="回收站：恢复已删除的任务"
          aria-label="回收站"
        >
          <Icon name="trash" size={14} />
          <span>回收站</span>
        </NavLink>
        <NavLink
          to="/settings"
          className={({ isActive }) => `sidebar-profile${isActive ? ' is-active' : ''}`}
          title="设置（Ctrl + ,）"
          aria-label="设置"
        >
          <span className="sidebar-profile-avatar" aria-hidden="true">
            <Icon name="settings" size={15} />
          </span>
          <span className="sidebar-profile-text">
            <strong>设置</strong>
            <small>外观、启动页与本地数据</small>
          </span>
        </NavLink>
      </div>
    </aside>
  );
}
