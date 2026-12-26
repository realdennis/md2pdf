import React, { useEffect } from 'react';
import styled from 'styled-components';
import { Header, Markdown } from './Components';
import { Provider } from 'nonaction';
import { TextContainer } from './Container';
const App = ({ className }) => {
  useEffect(() => {
    const preventNavigation = event => event.preventDefault();
    const confirmExit = event => {
      event.preventDefault();
      event.returnValue = 'Please check and backup the change before refresh or leave.';
    };

    window.addEventListener('drop', preventNavigation, true);
    window.addEventListener('dragover', preventNavigation, true);
    window.addEventListener('beforeunload', confirmExit);
    return () => {
      window.removeEventListener('drop', preventNavigation, true);
      window.removeEventListener('dragover', preventNavigation, true);
      window.removeEventListener('beforeunload', confirmExit);
    };
  }, []);

  return (
    <div className={className} id="md2pdf-app">
      <Provider inject={[TextContainer]}>
        <Header />
        <Markdown />
      </Provider>
    </div>
  );
};
export default styled(App)`
  height: 100%;
  display: flex;
  flex-direction: column;
  font-family: 微軟正黑體, sans-serif;
  @media print {
    &,
    div {
      display: block;
      height: auto;
      /* Reset to normalize for FireFox */
    }
    .no-print,
    .no-print * {
      display: none !important;
    }
  }
`;
