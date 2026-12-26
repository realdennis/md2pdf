import React from 'react';
import { render } from '@testing-library/react';
import App from './App';

test('<App/> guards against navigation only while mounted', () => {
  const { unmount } = render(<App />);
  const events = ['drop', 'dragover', 'beforeunload'];
  const dispatch = type =>
    window.dispatchEvent(new Event(type, { cancelable: true }));

  events.forEach(type => expect(dispatch(type)).toBe(false));
  unmount();
  events.forEach(type => expect(dispatch(type)).toBe(true));
});
