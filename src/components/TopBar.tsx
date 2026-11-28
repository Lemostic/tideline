import { useLocation, useNavigate } from 'react-router-dom';
import { Icon } from '@/components/Icon';
import { useSnapshot } from '@/store/appStore';
import { useUiStore } from '@/store/uiStore';
import { useUpdateStore } from '@/store/updateStore';

const SECTION_LABELS: Record<string, string> = {
  '/': '工作台',
  '/tasks': '我的任务',
  '/inbox': '收件箱',
  '/templates': '模板中心',
  '/requirements': '需求拆解',
  '/import': '导入看板',
  '/trash': '回收站',
  '/settings': '设置',
  '/dashboard': '仪表盘',
  '/board-sets': '看板集',
  '/goals': '目标',
  '/team': '项目管理',
};

function sectionLabelFor(pathname: string): string | undefined {
  if (pathname.startsWith('/team')) return '项目管理';
  return SECTION_LABELS[pathname];
}

export function TopBar() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const openSearch = useUiStore((state) => state.openSearch);
  const openNewBoard = useUiStore((state) => state.openNewBoard);
  const snapshot = useSnapshot();
  const update = useUpdateStore((state) => state.result);

  const boardId = pathname.startsWith('/board/') ? pathname.slice('/board/'.length) : null;
  const board = boardId ? snapshot.boards.find((item) => item.id === boardId) : undefined;
  const boardSetId = pathname.startsWith('/board-sets/')
    ? pathname.slice('/board-sets/'.length)
    : null;
  const boardSet = boardSetId
    ? snapshot.boardSets.find((item) => item.id === boardSetId)
    : undefined;
  const goalId = pathname.startsWith('/goals/') ? pathname.slice('/goals/'.length) : null;
  const goal = goalId ? snapshot.goals.find((item) => item.id === goalId) : undefined;
  const projectId = pathname.startsWith('/team/') ? pathname.slice('/team/'.length) : null;
  const project = projectId ? snapshot.projects.find((item) => item.id === projectId) : undefined;
  const crumb = board ? (
    <>
      <button className="btn btn-icon" onClick={() => navigate('/')} aria-label="返回工作台">
        <Icon name="arrow-left" size={15} />
      </button>
      <span>工作台</span>
      <Icon name="chevron-right" size={12} />
      <strong>{board.title}</strong>
    </>
  ) : boardSet ? (
    <>
      <button className="btn btn-icon" onClick={() => navigate('/board-sets')} aria-label="返回看板集">
        <Icon name="arrow-left" size={15} />
      </button>
      <span>看板集</span>
      <Icon name="chevron-right" size={12} />
      <strong>{boardSet.title}</strong>
    </>
  ) : goal ? (
    <>
      <button className="btn btn-icon" onClick={() => navigate('/goals')} aria-label="返回目标">
        <Icon name="arrow-left" size={15} />
      </button>
      <span>目标</span>
      <Icon name="chevron-right" size={12} />
      <strong>{goal.title}</strong>
    </>
  ) : project ? (
    <>
      <button className="btn btn-icon" onClick={() => navigate('/team')} aria-label="返回项目空间">
        <Icon name="arrow-left" size={15} />
      </button>
      <span>项目空间</span>
      <Icon name="chevron-right" size={12} />
      <strong>{project.name}</strong>
    </>
  ) : (
    <>
      <Icon name="layout-grid" size={14} />
      <strong>{sectionLabelFor(pathname) ?? '潮线'}</strong>
    </>
  );

  return (
    <header className="topbar">
      <div className="topbar-crumb">{crumb}</div>
      <div className="topbar-spacer" />
      <div className="topbar-actions">
        {update?.hasUpdate && update.latest ? (
          <button
            type="button"
            className="topbar-update"
            onClick={() => navigate('/settings')}
            title={`发现新版本 ${update.latest.version}`}
          >
            <Icon name="download" size={13} />
            可更新 v{update.latest.version}
          </button>
        ) : null}
        <button className="search-trigger" onClick={openSearch} aria-label="搜索">
          <Icon name="search" size={15} />
          <span>搜索看板或任务</span>
          <kbd>Ctrl K</kbd>
        </button>
        <button className="btn btn-primary btn-sm" onClick={openNewBoard}>
          <Icon name="plus" size={14} />
          新建看板
        </button>
      </div>
    </header>
  );
}
