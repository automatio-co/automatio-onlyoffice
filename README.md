# Automatio for ONLYOFFICE

A panel in ONLYOFFICE documents, spreadsheets and presentations. Ask an AI agent, search the web or read a page, and put the result at the cursor. What it does, what it costs and which data it sends: [automatio/README.md](automatio/README.md).

![The panel next to a document](automatio/resources/store/screenshots/screen_1.png)

## Install

Needs ONLYOFFICE 8.0 or newer and an account at [automatio.ai](https://automatio.ai).

* **On a server:** copy the folder `automatio` to `/var/www/onlyoffice/documentserver/sdkjs-plugins/`.
* **Desktop:** put the content of the folder `automatio` in a zip file, name it `automatio.plugin`, and add it in **Plugins > Plugin Manager > Install plugin manually**.

Then open the **Plugins** tab, choose **Automatio** and paste an API key from [automatio.ai/integrations](https://automatio.ai/integrations?tab=api-keys).

## Test

```sh
npm ci
npm run check         # types of the ONLYOFFICE plugin API
npm test              # Markdown to document nodes
npm run test:editors  # the real editors, needs a Document Server on http://localhost with the plugin and the example app
```

The test in the editors uses a stand-in for the service and needs no account. It runs on every push, see [test.yml](.github/workflows/test.yml).

MIT license. Questions: [issues](https://github.com/automatio-co/automatio-onlyoffice/issues) or support@automatio.ai
