import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { installModelContext } from './app/webmcp/model-context';

// modelContext (prawdziwy lub atrapa) musi byc gotowy, zanim Angular zarejestruje narzedzia podczas bootstrapu.
installModelContext();

bootstrapApplication(App, appConfig)
  .catch((err) => console.error(err));
