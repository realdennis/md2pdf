import React from 'react';
import ReactDOM from 'react-dom';
import 'normalize.css';
import './styles.css';
import App from './App';
import * as serviceWorkerRegistration from './serviceWorkerRegistration';
const rootElement = document.getElementById('root');

ReactDOM.render(<App />, rootElement);
serviceWorkerRegistration.register();
