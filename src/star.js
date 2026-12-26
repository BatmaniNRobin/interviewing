const crypto = require('node:crypto');

function idFor(title, text) {
  return crypto.createHash('sha256').update(`${title}\n${text}`).digest('hex').slice(0, 16);
}

function cleanList(value = '') {
  return value.split(',').map((item) => item.trim().toLowerCase()).filter(Boolean);
}

function parseStoryMarkdown(markdown, source = 'inline') {
  const blocks = markdown.split(/\n\s*---\s*\n/g).map((block) => block.trim()).filter(Boolean);
  const stories = [];
  for (const block of blocks) {
    const titleMatch = block.match(/^#\s*Story:\s*(.+)$/im);
    if (!titleMatch) continue;
    const title = titleMatch[1].trim();
    const story = {
      id: idFor(title, block),
      title,
      tags: [],
      competencies: [],
      situation: '',
      task: '',
      action: '',
      result: '',
      metrics: '',
      source,
      raw: block,
    };

    for (const line of block.split(/\r?\n/)) {
      const meta = line.match(/^(tags|competencies|metrics)\s*:\s*(.+)$/i);
      if (!meta) continue;
      const key = meta[1].toLowerCase();
      if (key === 'metrics') story.metrics = meta[2].trim();
      else story[key] = cleanList(meta[2]);
    }

    const sections = [...block.matchAll(/^##\s*(Situation|Task|Action|Result)\s*\n([\s\S]*?)(?=^##\s+|^#\s*Story:|\s*$)/gim)];
    for (const section of sections) {
      story[section[1].toLowerCase()] = section[2].trim();
    }
    stories.push(story);
  }
  return stories;
}

function storyKeywords(story) {
  const text = [story.title, ...(story.tags || []), ...(story.competencies || [])].join(' ');
  return [...new Set((text.toLowerCase().match(/[a-z][a-z0-9-]+/g) || []).filter((word) => word.length > 3))];
}

function relevantStories(prompt, stories, limit = 2) {
  const promptWords = new Set((prompt.text.toLowerCase().match(/[a-z][a-z0-9-]+/g) || []).filter((word) => word.length > 3));
  return stories
    .map((story) => {
      const overlap = storyKeywords(story).filter((word) => promptWords.has(word)).length;
      return { story, overlap };
    })
    .sort((a, b) => b.overlap - a.overlap)
    .slice(0, limit)
    .map(({ story }) => ({ id: story.id, title: story.title, tags: story.tags, competencies: story.competencies }));
}

module.exports = { parseStoryMarkdown, storyKeywords, relevantStories };
