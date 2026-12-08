import { offerDraft, rememberLaunch, takeDraft, takePendingPrompt } from '../created-sessions';

describe('created sessions registry', () => {
  it('hands a pending prompt over once', () => {
    rememberLaunch('s1', { prompt: 'go' });
    expect(takePendingPrompt('s1')).toBe('go');
    expect(takePendingPrompt('s1')).toBeUndefined();
  });

  it('hands an offered draft over once, per session', () => {
    offerDraft('s2', 'make PDFs');
    expect(takeDraft('s3')).toBeUndefined();
    expect(takeDraft('s2')).toBe('make PDFs');
    expect(takeDraft('s2')).toBeUndefined();
  });
});
