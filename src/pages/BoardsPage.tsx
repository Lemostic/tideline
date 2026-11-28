import { useMemo, useState } from 'react';
import { Icon } from '@/components/Icon';
import { PageHeadBand } from '@/components/PageHeadBand';
import { BoardCard, NewBoardCard } from '@/features/home/BoardCard';
import { DeleteBoardDialog, RenameBoardDialog } from '@/features/home/BoardDialogs';
import { rootCards } from '@/lib/taskTree';
import type { Board } from '@/lib/types';
import { useAppStore, useSnapshot } from '@/store/appStore';
import { useUiStore } from '@/store/uiStore';
import './boards.css';

export function BoardsPage() {
  const snapshot = useSnapshot();
  const toggleStar = useAppStore((state) => state.toggleStar);
  const openNewBoard = useUiStore((state) => state.openNewBoard);
  const [renameTarget, setRenameTarget] = useState<Board | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Board | null>(null);
  const taskCards = useMemo(() => rootCards(snapshot.cards), [snapshot.cards]);
  const countByBoard = useMemo(() => {
    const map = new Map<string, number>();
    for (const card of taskCards) map.set(card.boardId, (map.get(card.boardId) ?? 0) + 1);
    return map;
  }, [taskCards]);

  return (
    <div className="page boards-page">
      <PageHeadBand
        eyebrow="看板"
        title="全部看板"
        description="每个看板是一种视角，切换视图和筛选都不会改动原始数据。"
        readouts={[
          { label: '看板', value: snapshot.boards.length },
          { label: '任务', value: taskCards.length },
        ]}
        actions={
          <button type="button" className="btn btn-primary" onClick={openNewBoard}>
            <Icon name="plus" size={14} />
            新建看板
          </button>
        }
      />

      <div className="boards-grid">
        {snapshot.boards.map((board) => (
          <BoardCard
            key={board.id}
            board={board}
            taskCount={countByBoard.get(board.id) ?? 0}
            onToggleStar={(target) => void toggleStar(target.id).catch(() => undefined)}
            onRename={setRenameTarget}
            onDelete={setDeleteTarget}
          />
        ))}
        <NewBoardCard onClick={openNewBoard} />
      </div>

      {renameTarget ? (
        <RenameBoardDialog board={renameTarget} onClose={() => setRenameTarget(null)} />
      ) : null}
      {deleteTarget ? (
        <DeleteBoardDialog
          board={deleteTarget}
          listCount={
            snapshot.lists.filter((list) => list.boardId === deleteTarget.id).length
          }
          taskCount={countByBoard.get(deleteTarget.id) ?? 0}
          onClose={() => setDeleteTarget(null)}
        />
      ) : null}
    </div>
  );
}
