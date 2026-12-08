import type { Item } from '@openworker-mobile/protocol';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Alert } from 'react-native';

import { PlanCardBody } from '@/features/session/plan-card';

type PlanItem = Extract<Item, { kind: 'planreq' }>;
const plan = (extra: Partial<PlanItem> = {}): PlanItem =>
  ({ kind: 'planreq', plan: '1. Read the file\n2. Fix the bug', ...extra }) as PlanItem;

describe('PlanCardBody', () => {
  it('approves and keeps asking per step', async () => {
    const onRespond = jest.fn();
    await render(<PlanCardBody item={plan()} actionable onRespond={onRespond} />);
    await fireEvent.press(screen.getByText('Approve — ask per step'));
    expect(onRespond).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'plan_response', approved: true, mode: 'interactive' }),
      'approved',
    );
  });

  it('confirms before Approve & run, which switches to bypass', async () => {
    const onRespond = jest.fn();
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await render(<PlanCardBody item={plan()} actionable onRespond={onRespond} />);
    await fireEvent.press(screen.getByText('Approve & run'));
    expect(onRespond).not.toHaveBeenCalled();
    const buttons = alert.mock.calls[0][2] ?? [];
    buttons.find((b) => b.text === 'Approve & run')?.onPress?.();
    expect(onRespond).toHaveBeenCalledWith(
      expect.objectContaining({ approved: true, mode: 'auto' }),
      'approved',
    );
    alert.mockRestore();
  });

  it('sends feedback when changes are requested', async () => {
    const onRespond = jest.fn();
    await render(<PlanCardBody item={plan()} actionable onRespond={onRespond} />);
    await fireEvent.press(screen.getByText('Request changes'));
    await fireEvent.changeText(screen.getByLabelText('Feedback on the plan'), 'Add tests first');
    await fireEvent.press(screen.getByText('Send feedback'));
    expect(onRespond).toHaveBeenCalledWith(
      expect.objectContaining({ approved: false, feedback: 'Add tests first' }),
      'rejected',
    );
  });

  it('lists auto-approve steps and only approves, without changing mode', async () => {
    const onRespond = jest.fn();
    await render(
      <PlanCardBody
        item={plan({
          autoApprove: true,
          steps: [{ kind: 'delete', target: 'build/', risky: true }],
        })}
        actionable
        onRespond={onRespond}
      />,
    );
    expect(screen.getByText('Delete · risky')).toBeTruthy();
    expect(screen.queryByText('Approve & run')).toBeNull();
    await fireEvent.press(screen.getByText('Approve'));
    const frame = onRespond.mock.calls[0][0];
    expect(frame.approved).toBe(true);
    expect(frame.mode).toBeUndefined();
  });

  it('never offers a mode change under auto-approve, even without steps', async () => {
    await render(
      <PlanCardBody item={plan({ autoApprove: true })} actionable onRespond={jest.fn()} />,
    );
    expect(screen.queryByText('Approve & run')).toBeNull();
    expect(screen.getByText('Approve')).toBeTruthy();
  });

  it('never shows the scoped-grant note on a plan that can switch modes', async () => {
    await render(
      <PlanCardBody
        item={plan({ steps: [{ kind: 'run', target: 'npm test', risky: false }] })}
        actionable
        onRespond={jest.fn()}
      />,
    );
    expect(screen.getByText('Run')).toBeTruthy();
    expect(screen.queryByText(/these exact steps/)).toBeNull();
    expect(screen.getByText(/not\s+limited to the steps/)).toBeTruthy();
    expect(screen.getByText('Approve & run')).toBeTruthy();
  });

  it('shows the outcome once answered', async () => {
    await render(
      <PlanCardBody item={plan({ resolved: 'approved' })} actionable onRespond={jest.fn()} />,
    );
    expect(screen.getByText('Plan approved')).toBeTruthy();
  });
});
