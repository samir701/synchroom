import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { QueuePanel } from '@/components/queue/QueuePanel';
import type { QueueItem } from '@/services/queueApi';

const sampleItems: QueueItem[] = [
  {
    id: 'q-1',
    videoId: 'vid-1',
    title: 'First Track',
    channelTitle: 'Artist A',
    thumbnailUrl: 'https://img.example/1.jpg',
    durationSeconds: 180,
    durationFormatted: '3:00',
    position: 0,
    addedBy: { username: 'alice', displayName: 'Alice', avatarUrl: null },
    addedAt: '2026-01-01T00:00:00.000Z',
    canRemove: true,
  },
  {
    id: 'q-2',
    videoId: 'vid-2',
    title: 'Second Track',
    channelTitle: 'Artist B',
    thumbnailUrl: null,
    durationSeconds: 210,
    durationFormatted: '3:30',
    position: 1,
    addedBy: { username: 'bob', displayName: 'Bob', avatarUrl: null },
    addedAt: '2026-01-01T00:01:00.000Z',
    canRemove: false,
  },
];

describe('QueuePanel (Phase 09 Frontend)', () => {
  it('renders empty queue state cleanly', () => {
    render(
      <QueuePanel
        items={[]}
        loading={false}
        mutating={false}
        error={null}
        isOwner={false}
        lastPromoted={null}
        onRemove={vi.fn()}
        onReorder={vi.fn()}
        onClear={vi.fn()}
        onPlayNext={vi.fn()}
      />,
    );

    expect(screen.getByText(/queue is empty/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /clear/i })).not.toBeInTheDocument();
  });

  it('shows owner controls and reorders items when arrow button is clicked', () => {
    const onReorder = vi.fn();
    const onPlayNext = vi.fn();

    render(
      <QueuePanel
        items={sampleItems}
        loading={false}
        mutating={false}
        error={null}
        isOwner={true}
        lastPromoted={null}
        onRemove={vi.fn()}
        onReorder={onReorder}
        onClear={vi.fn()}
        onPlayNext={onPlayNext}
      />,
    );

    expect(screen.getByText('Up Next (2)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /next/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /clear/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /move second track up/i }));
    expect(onReorder).toHaveBeenCalledWith(['q-2', 'q-1']);

    fireEvent.click(screen.getByRole('button', { name: /next/i }));
    expect(onPlayNext).toHaveBeenCalledTimes(1);
  });

  it('enforces member permission visibility (no owner controls, only own remove)', () => {
    const onRemove = vi.fn();

    render(
      <QueuePanel
        items={sampleItems}
        loading={false}
        mutating={false}
        error={null}
        isOwner={false}
        lastPromoted={null}
        onRemove={onRemove}
        onReorder={vi.fn()}
        onClear={vi.fn()}
        onPlayNext={vi.fn()}
      />,
    );

    expect(screen.queryByRole('button', { name: /next/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /clear/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /remove first track/i })).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /remove second track/i }),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /remove first track/i }));
    expect(onRemove).toHaveBeenCalledWith('q-1');
  });
});
