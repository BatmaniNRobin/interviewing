const fs = require('node:fs');
const path = require('node:path');

const EMPTY = { prompts: [], stories: [], sessions: [] };

class JsonDatabase {
  constructor(filePath) {
    this.filePath = filePath;
    this.data = structuredClone(EMPTY);
    this.load();
  }

  load() {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    if (!fs.existsSync(this.filePath)) {
      this.save();
      return;
    }
    const raw = fs.readFileSync(this.filePath, 'utf8').trim();
    if (!raw) return;
    const parsed = JSON.parse(raw);
    this.data = { ...structuredClone(EMPTY), ...parsed };
  }

  save() {
    const tmp = `${this.filePath}.tmp`;
    fs.writeFileSync(tmp, `${JSON.stringify(this.data, null, 2)}\n`);
    fs.renameSync(tmp, this.filePath);
  }

  all(collection) {
    return this.data[collection] || [];
  }

  find(collection, id) {
    return this.all(collection).find((item) => item.id === id) || null;
  }

  insert(collection, item) {
    this.data[collection].push(item);
    this.save();
    return item;
  }

  insertMany(collection, items) {
    this.data[collection].push(...items);
    this.save();
    return items;
  }

  update(collection, id, patch) {
    const index = this.data[collection].findIndex((item) => item.id === id);
    if (index === -1) return null;
    this.data[collection][index] = { ...this.data[collection][index], ...patch };
    this.save();
    return this.data[collection][index];
  }

  upsertById(collection, item) {
    const existing = this.find(collection, item.id);
    if (existing) return existing;
    return this.insert(collection, item);
  }
}

module.exports = { JsonDatabase, EMPTY };
