import { fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';

import { Markdown } from '@/components/markdown';

describe('Markdown', () => {
  it('renders emphasis, code, lists and tables without the markup', async () => {
    await render(
      <Markdown
        text={
          '**Result: 3 entries** and `ls`\n\n- one\n- two\n\n| Entry | Type |\n|---|---|\n| `.git` | directory |\n\n```bash\nls -la\n```'
        }
      />,
    );
    expect(screen.getByText('Result: 3 entries')).toBeTruthy();
    expect(screen.getByText('ls')).toBeTruthy();
    expect(screen.getByText('one')).toBeTruthy();
    expect(screen.getByText('Entry')).toBeTruthy();
    expect(screen.getByText('directory')).toBeTruthy();
    expect(screen.getByText('ls -la')).toBeTruthy();
    expect(screen.queryByText(/\*\*/)).toBeNull();
    expect(screen.queryByText(/\|---/)).toBeNull();
  });

  it('shows HTML as text and only opens web and mail links', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await render(
      <Markdown text={'<b>hi</b>\n\n[ok](https://example.com) [bad](javascript:alert(1))'} />,
    );
    expect(screen.getByText('<b>hi</b>')).toBeTruthy();
    await fireEvent.press(screen.getByText('ok'));
    await fireEvent.press(screen.getByText('bad'));
    expect(open).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledWith('https://example.com');
  });

  it('shows task list items once, with a box and no markup', async () => {
    await render(<Markdown text={'- [x] done\n- [ ] todo\n\n1. [x] loose\n\n2. [ ] item'} />);
    expect(screen.getByText('done')).toBeTruthy();
    expect(screen.getByText('todo')).toBeTruthy();
    expect(screen.getByText('loose')).toBeTruthy();
    expect(screen.getAllByText('☑')).toHaveLength(2);
    expect(screen.getAllByText('☐')).toHaveLength(2);
    expect(screen.queryByText(/\[[x ]\]/)).toBeNull();
  });

  it('joins soft line breaks inside a paragraph', async () => {
    await render(<Markdown text={'one line\nnext line'} />);
    expect(screen.getByText('one line next line')).toBeTruthy();
  });
});
