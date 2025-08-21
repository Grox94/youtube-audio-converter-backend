const express = require('express');
const cors = require('cors');
const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');

const app = express();
app.use(cors());
app.use(express.json());

const jobs = {};

function ensureJobsDir() {
    if (!fs.existsSync('jobs')) fs.mkdirSync('jobs');
}
ensureJobsDir();

app.post('/api/convert', (req, res) => {
    const { url, format } = req.body;
    if (!url || !format) {
        return res.status(400).json({ error: 'Missing url or format' });
    }
    const jobId = uuidv4();
    const outDir = path.join('jobs', jobId);
    fs.mkdirSync(outDir, { recursive: true });
    const audioPath = path.join(outDir, `audio.${format}`);

    // yt-dlp command
    const args = [
        '-x',
        '--audio-format', format,
        '--audio-quality', '192K',
        '--write-thumbnail',
        '--write-info-json',
        '-o', audioPath,
        url
    ];

    execFile('yt-dlp', args, { cwd: outDir }, (error, stdout, stderr) => {
        if (error) {
            fs.rmSync(outDir, { recursive: true, force: true });
            return res.status(400).json({ error: stderr || error.message });
        }
        // Find info json
        const infoJsonFile = fs.readdirSync(outDir).find(f => f.endsWith('.info.json'));
        let title = '', duration = 0, thumbnail = '';
        if (infoJsonFile) {
            try {
                const info = JSON.parse(fs.readFileSync(path.join(outDir, infoJsonFile)));
                title = info.title || '';
                duration = info.duration || 0;
                thumbnail = info.thumbnail || '';
            } catch {}
        }
        jobs[jobId] = {
            audioPath,
            title,
            duration,
            thumbnail,
        };
        res.json({ jobId });
    });
});

app.get('/api/download', (req, res) => {
    const jobId = req.query.jobId;
    const job = jobs[jobId];
    if (!job || !fs.existsSync(job.audioPath)) {
        return res.status(404).send('Audio file not found');
    }
    res.download(job.audioPath, path.basename(job.audioPath));
});

app.get('/api/info', (req, res) => {
    const jobId = req.query.jobId;
    const job = jobs[jobId];
    if (!job) {
        return res.status(404).json({ error: 'Info not found' });
    }
    res.json({
        title: job.title,
        duration: job.duration,
        thumbnail: job.thumbnail,
    });
});

const PORT = process.env.PORT || 8080;
app.listen(PORT, () => {
    console.log(`Backend listening on port ${PORT}`);
});
