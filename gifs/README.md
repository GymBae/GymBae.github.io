# gifs/

Put exercise demonstration GIFs here to ship them with the app.

## How to use

1. Add your GIF files to this folder, for example:

   ```
   gifs/squat.gif
   gifs/bench-press.gif
   gifs/lat-pulldown.gif
   ```

   Use simple file names: lowercase letters, numbers and dashes, no spaces.

2. Commit and push them to GitHub (or upload them on github.com with **Add file → Upload files** while inside this folder).

3. In the app, edit an exercise. Under **Demo GIF**, choose **Repo** and type the relative path:

   ```
   gifs/squat.gif
   ```

   Don't start it with `/`. A leading slash would point to the root of `github.io` instead of your project, and the GIF would not load. The app removes a leading slash automatically.

## Tips

- Keep each GIF small (ideally under 2 MB) so it loads fast on mobile data. Tools like ezgif.com can resize and optimize GIFs.
- Once a GIF has been viewed, it is cached for offline use.
- File names are case-sensitive on GitHub Pages: `Squat.gif` and `squat.gif` are different files.
- Other options in the app: **Upload** stores a GIF on your phone only (in IndexedDB, included in backups), and **URL** links to a GIF on the web.
