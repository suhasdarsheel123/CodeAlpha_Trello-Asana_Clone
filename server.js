require('dotenv').config();
const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const pool = require('./db');

const http = require('http');
const { Server } = require('socket.io');

const app = express();
app.use(cors());
app.use(express.json());

const server = http.createServer(app);
const io = new Server(server, {
    cors: {
        origin: "*", // Allows your frontend to connect safely
        methods: ["GET", "POST", "PUT", "DELETE"]
    }
});

// --- 3. LISTEN FOR CONNECTIONS ---
io.on('connection', (socket) => {
    console.log(`⚡ A user connected: ${socket.id}`);

    // When a user opens a project board, they "join" that specific room
    socket.on('join_project', (projectId) => {
        socket.join(projectId);
        console.log(`User joined project room: ${projectId}`);
    });

    socket.on('disconnect', () => {
        console.log(`🔴 User disconnected: ${socket.id}`);
    });
});

// ==========================================
// 1. AUTHENTICATION ROUTES
// ==========================================

// Register
app.post('/api/register', async (req, res) => {
    const { username, email, password } = req.body;
    try {
        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(password, salt);
        await pool.query(
            'INSERT INTO users (username, email, password) VALUES (?, ?, ?)',
            [username, email, hashedPassword]
        );
        res.status(201).json({ message: 'User registered successfully!' });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Error registering user. Email might be in use.' });
    }
});

// Login
app.post('/api/login', async (req, res) => {
    const { email, password } = req.body;
    try {
        const [users] = await pool.query('SELECT * FROM users WHERE email = ?', [email]);
        if (users.length === 0) return res.status(401).json({ message: 'Invalid credentials' });

        const user = users[0];
        const isMatch = await bcrypt.compare(password, user.password);
        if (!isMatch) return res.status(401).json({ message: 'Invalid credentials' });

        res.json({ message: 'Login successful', userId: user.id, username: user.username });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Server error during login' });
    }
});

// ==========================================
// 2. PROJECT ROUTES
// ==========================================

// Create a new Project
app.post('/api/projects', async (req, res) => {
    const { name, description, created_by } = req.body;
    
    try {
        // 1. Insert the new project
        const [result] = await pool.query(
            'INSERT INTO projects (name, description, created_by) VALUES (?, ?, ?)',
            [name, description, created_by]
        );
        
        const newProjectId = result.insertId;

        // 2. Immediately add the creator to the project_members table!
        // (If we don't do this, the creator won't have access to their own project)
        await pool.query(
            'INSERT INTO project_members (project_id, user_id) VALUES (?, ?)',
            [newProjectId, created_by]
        );

        res.status(201).json({ message: 'Project created successfully!', projectId: newProjectId });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Error creating project' });
    }
});

// Get all Projects for a specific user
app.get('/api/users/:id/projects', async (req, res) => {
    const userId = req.params.id;
    try {
        // We use a JOIN to only fetch projects where the user is listed as a member
        const query = `
            SELECT p.id, p.name, p.description, p.created_at 
            FROM projects p
            JOIN project_members pm ON p.id = pm.project_id
            WHERE pm.user_id = ?
            ORDER BY p.created_at DESC
        `;
        const [projects] = await pool.query(query, [userId]);
        res.json(projects);
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Error fetching projects' });
    }
});
// Invite a user to a project by their email
app.post('/api/projects/:projectId/invite', async (req, res) => {
    const { projectId } = req.params;
    const { email } = req.body;

    try {
        // 1. Find the user by their email
        const [users] = await pool.query('SELECT id FROM users WHERE email = ?', [email]);
        if (users.length === 0) return res.status(404).json({ message: 'No user found with that email.' });
        
        const targetUserId = users[0].id;

        // 2. Check if they are already in the project
        const [existing] = await pool.query('SELECT * FROM project_members WHERE project_id = ? AND user_id = ?', [projectId, targetUserId]);
        if (existing.length > 0) return res.status(400).json({ message: 'User is already in this project!' });

        // 3. Add them to the project!
        await pool.query('INSERT INTO project_members (project_id, user_id) VALUES (?, ?)', [projectId, targetUserId]);
        res.json({ message: 'User successfully added to the project!' });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Error inviting user' });
    }
});

// Get all members of a specific project
app.get('/api/projects/:projectId/members', async (req, res) => {
    const { projectId } = req.params;
    try {
        const query = `
            SELECT u.id, u.username 
            FROM users u
            JOIN project_members pm ON u.id = pm.user_id
            WHERE pm.project_id = ?
        `;
        const [members] = await pool.query(query, [projectId]);
        res.json(members);
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Error fetching members' });
    }
});
// ==========================================
// 3. TASK ROUTES
// ==========================================

// Create a new Task inside a Project
app.post('/api/projects/:projectId/tasks', async (req, res) => {
    const { projectId } = req.params;
    const { title, description, assigned_to } = req.body;

    try {
        const [result] = await pool.query(
            'INSERT INTO tasks (project_id, title, description, assigned_to) VALUES (?, ?, ?, ?)',
            [projectId, title, description, assigned_to || null]
        );
        res.status(201).json({ message: 'Task created successfully', taskId: result.insertId });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Error creating task' });
    }
});

// Get all Tasks for a specific Project
app.get('/api/projects/:projectId/tasks', async (req, res) => {
    const { projectId } = req.params;
    try {
        // We JOIN with the users table so we can see the username of the person assigned!
        const query = `
            SELECT t.*, u.username AS assigned_user 
            FROM tasks t
            LEFT JOIN users u ON t.assigned_to = u.id
            WHERE t.project_id = ?
            ORDER BY t.created_at ASC
        `;
        const [tasks] = await pool.query(query, [projectId]);
        res.json(tasks);
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Error fetching tasks' });
    }
});

// Update a Task's Status (To Do -> In Progress -> Done)
app.put('/api/tasks/:taskId/status', async (req, res) => {
    const { taskId } = req.params;
    const { status } = req.body; // Expects 'To Do', 'In Progress', or 'Done'

    try {
        await pool.query('UPDATE tasks SET status = ? WHERE id = ?', [status, taskId]);
        res.json({ message: 'Task status updated!' });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Error updating task' });
    }
});
// Delete a Task
app.delete('/api/tasks/:taskId', async (req, res) => {
    const { taskId } = req.params;
    try {
        await pool.query('DELETE FROM tasks WHERE id = ?', [taskId]);
        res.json({ message: 'Task deleted successfully!' });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Error deleting task' });
    }
});
// ==========================================
// 4. COMMENT ROUTES
// ==========================================

// Add a comment to a Task
app.post('/api/tasks/:taskId/comments', async (req, res) => {
    const { taskId } = req.params;
    const { user_id, content } = req.body;

    try {
        await pool.query(
            'INSERT INTO comments (task_id, user_id, content) VALUES (?, ?, ?)',
            [taskId, user_id, content]
        );
        // Broadcast to everyone in this project room that a new comment was added!
        io.to(projectId).emit('new_comment', { taskId, user_id, content });
        res.status(201).json({ message: 'Comment added successfully' });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Error adding comment' });
    }
});

// Get all comments for a Task
app.get('/api/tasks/:taskId/comments', async (req, res) => {
    const { taskId } = req.params;
    try {
        const query = `
            SELECT c.*, u.username 
            FROM comments c
            JOIN users u ON c.user_id = u.id
            WHERE c.task_id = ?
            ORDER BY c.created_at ASC
        `;
        const [comments] = await pool.query(query, [taskId]);
        res.json(comments);
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Error fetching comments' });
    }
});

// ==========================================
// START SERVER (UPDATED FOR SOCKETS)
// ==========================================
const PORT = process.env.PORT || 5000;
// CRITICAL: Notice this says server.listen now, NOT app.listen!
server.listen(PORT, () => {
    console.log(`Task Manager Server (with WebSockets) running on port ${PORT}`);
});