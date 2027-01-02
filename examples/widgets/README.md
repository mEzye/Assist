# Making a widget

Every widget is a block in the same container. What is inside comes from a template, described in [`shared/widgets.ts`](../../shared/widgets.ts).

`npm run example` opens Assist with a filled board on `http://localhost:3100` and prints the login. It keeps its data in `.data-example`; delete that folder to start over.

## From ready parts: no code

A template is JSON. It is kept in the database once, however many boards use it.

```json
{
  "name": "Books",
  "fields": { "cover": "image", "title": "text" },
  "labels": { "cover": "Cover", "title": "Title" },
  "view": { "type": "grid", "show": ["cover", "title"], "ratio": "portrait" }
}
```

In the app: right-click a widget, "Add widget", paste the JSON under "From a template", "Create".

| Part | Values |
| --- | --- |
| `fields` | up to 20 names, each `text`, `image`, `link`, `number` or `check` |
| `labels` | optional names of the fields for people |
| `view.type` | `grid` (cards) or `list` (rows) |
| `view.show` | which fields are shown, in this order |
| `view.ratio` | optional crop of the pictures: `portrait`, `square` or `landscape` |

Ready examples: [`films.json`](films.json), [`where-files-are.json`](where-files-are.json).

## With its own code: a standard widget

For something ready parts cannot do, such as the weather.

1. Add the template to `standardTemplates` in `shared/widgets.ts`:

   ```ts
   { id: 'hello', version: 1, name: 'Hello', fields: { text: 'text' }, view: { type: 'builtin' }, access: [] },
   ```

2. Write the component, `web/widgets/HelloWidget.tsx`:

   ```tsx
   import { describeWidget } from './registry';
   import type { WidgetProps } from './registry';
   import { useItems } from './useItems';
   import { WidgetFrame } from './WidgetFrame';

   export default function HelloWidget({ widget, tile, compact, onCollapse, onError }: WidgetProps) {
     const { title, collapseLabel } = describeWidget(widget.id, [widget], []);
     const { items = [], add } = useItems(widget.id, onError);
     return (
       <WidgetFrame id={widget.id} title={title} aria-label={title} tile={tile}
         collapseLabel={collapseLabel} onCollapse={compact ? undefined : onCollapse}>
         <div className="widget-body">
           {items.map((item) => <p key={item.id}>{String(item.data.text)}</p>)}
           {!compact && <button className="button subtle" onClick={() => void add({ text: 'Hello' })}>Hello</button>}
         </div>
       </WidgetFrame>
     );
   }
   ```

3. Register its icon, name and smallest size in `standard` of `web/widgets/registry.tsx`; the name is a key of `web/strings/widgets.ts`:

   ```tsx
   hello: {
     icon: Smile, min: { width: 188, height: 140 }, name: 'widgets.hello',
     component: lazy(() => import('./HelloWidget')),
   },
   ```

Moving, resizing, collapsing, renaming, removing and saving come from the container.

## Where the data is

- A placed widget and each of its entries are small records of their own. A change writes only that entry, and a board reads only its own widgets.
- Pictures are files in the media folder. A record holds only their ids.
- The view type `code`, a widget whose code is a file run in an isolated frame, is reserved in the format. The server refuses it for now.
