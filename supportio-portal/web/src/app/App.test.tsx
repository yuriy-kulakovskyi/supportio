import { render, screen } from '@testing-library/react';

import { App } from '@app/App';

describe('App', () => {
  it('renders the portal shell', () => {
    render(<App />);

    expect(
      screen.getByRole('heading', { name: 'Supportio Portal' }),
    ).toBeTruthy();
  });
});
