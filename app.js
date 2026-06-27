const API_URL = 'http://localhost:5000/api';
// Connect to our Socket.io server!
const socket = io('http://localhost:5000');

const currentUserId = localStorage.getItem('task_manager_user_id');
const currentUsername = localStorage.getItem('task_manager_username');

// If they aren't logged in, kick them back to the login page!
if (!currentUserId) {
    window.location.href = 'login.html';
}

let currentProjectId = null;

document.addEventListener('DOMContentLoaded', () => {
    // Show their actual username and a Logout button
    const userInfo = document.getElementById('user-info');
    userInfo.innerHTML = `
        <span style="margin-right: 15px;">Logged in as: <strong>${currentUsername}</strong></span>
        <button onclick="logout()" style="background: transparent; border: 1px solid white; width: auto; padding: 4px 10px;">Logout</button>
    `;
    loadProjects();
});

// Add the logout function
function logout() {
    localStorage.clear();
    window.location.href = 'login.html';
}

// --- 1. SOCKET.IO REAL-TIME LISTENER ---
socket.on('new_comment', (data) => {
    console.log("⚡ Real-time comment received!", data);
    
    // Find the comment list for the specific task and inject the new comment instantly
    const commentList = document.getElementById(`comment-list-${data.taskId}`);
    if (commentList) {
        commentList.innerHTML += `<div class="comment"><strong>User ${data.user_id}:</strong> ${data.content}</div>`;
        // Scroll to the bottom so they see the newest message
        commentList.scrollTop = commentList.scrollHeight; 
    }
});

// --- 2. LOAD PROJECTS ---
async function loadProjects() {
    try {
        const res = await fetch(`${API_URL}/users/${currentUserId}/projects`);
        const projects = await res.json();
        
        const list = document.getElementById('projects-list');
        list.innerHTML = '';
        
        projects.forEach(p => {
            list.innerHTML += `
                <div class="project-item" onclick="openProject(${p.id}, '${p.name}')">
                    ${p.name}
                </div>
            `;
        });
    } catch (error) { console.error("Error loading projects", error); }
}

async function createProject() {
    const name = document.getElementById('new-project-name').value;
    if (!name) return;
    
    await fetch(`${API_URL}/projects`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, description: '', created_by: currentUserId })
    });
    
    document.getElementById('new-project-name').value = '';
    loadProjects();
}

// --- 3. OPEN A PROJECT (AND JOIN THE SOCKET ROOM) ---
async function openProject(projectId, projectName) {
    currentProjectId = projectId;
    document.getElementById('board-area').style.display = 'block';
    document.getElementById('active-project-title').innerText = projectName;
    
    // Tell the server we are looking at this board so we get its real-time updates!
    socket.emit('join_project', projectId);
    
    loadTasks();
    loadProjectMembers();
}

// --- 4. LOAD TASKS (DRAG & DROP READY) ---
async function loadTasks() {
    const res = await fetch(`${API_URL}/projects/${currentProjectId}/tasks`);
    const tasks = await res.json();
    
    document.getElementById('col-todo').innerHTML = '';
    document.getElementById('col-inprogress').innerHTML = '';
    document.getElementById('col-done').innerHTML = '';
    
    for (let task of tasks) {
        const commentsRes = await fetch(`${API_URL}/tasks/${task.id}/comments`);
        const comments = await commentsRes.json();
        let commentsHTML = comments.map(c => `<div class="comment"><strong>${c.username || 'User ' + c.user_id}:</strong> ${c.content}</div>`).join('');

        // Notice the draggable="true" and ondragstart added to the main div!
        const taskHTML = `
            <div class="task-card" draggable="true" ondragstart="drag(event, ${task.id})" id="task-${task.id}">
                
                <div style="display: flex; justify-content: space-between; align-items: flex-start;">
                    <h4>📌 ${task.title}</h4>
                    <button class="delete-btn" onclick="deleteTask(${task.id})">🗑️ Delete</button>
                </div>

                <p style="font-size: 0.8rem; color: #0052cc;">
                    Assigned to: <strong>${task.assigned_user || 'Unassigned'}</strong>
                </p>
                
                <div class="comments-area">
                    <div class="comment-list" id="comment-list-${task.id}">
                        ${commentsHTML || '<p style="color:#999; font-size:0.8rem;">No comments yet.</p>'}
                    </div>
                    <div style="display:flex; gap:5px; margin-top: 10px;">
                        <input type="text" id="comment-input-${task.id}" placeholder="Reply...">
                        <button style="width:auto;" onclick="addComment(${task.id})">Send</button>
                    </div>
                </div>
            </div>
        `;

        if (task.status === 'To Do') document.getElementById('col-todo').innerHTML += taskHTML;
        else if (task.status === 'In Progress') document.getElementById('col-inprogress').innerHTML += taskHTML;
        else if (task.status === 'Done') document.getElementById('col-done').innerHTML += taskHTML;
    }
}

// --- NEW: DRAG AND DROP MECHANICS ---

// 1. Allow dropping into the columns
function allowDrop(ev) {
    ev.preventDefault(); 
}

// 2. When the user clicks and drags a card
function drag(ev, taskId) {
    ev.dataTransfer.setData("taskId", taskId);
    ev.target.classList.add('dragging'); // Makes it slightly transparent
    
    // Remove the transparent effect when they let go
    ev.target.addEventListener('dragend', () => {
        ev.target.classList.remove('dragging');
    }, { once: true });
}

// 3. When the user lets go of the mouse over a new column
async function drop(ev, newStatus) {
    ev.preventDefault();
    const taskId = ev.dataTransfer.getData("taskId"); // Get the ID of the dragged card
    
    try {
        // Ping the backend to save the new status
        const response = await fetch(`${API_URL}/tasks/${taskId}/status`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: newStatus })
        });
        
        if (response.ok) {
            loadTasks(); // Instantly reload the board so the card snaps into place
        }
    } catch (error) { console.error("Error moving task", error); }
}

// --- NEW: DELETE TASK ---
async function deleteTask(taskId) {
    const confirmDelete = window.confirm("Are you sure you want to delete this task? This cannot be undone.");
    if (!confirmDelete) return;

    try {
        const response = await fetch(`${API_URL}/tasks/${taskId}`, { method: 'DELETE' });
        if (response.ok) {
            loadTasks(); // Refresh the board
        }
    } catch (error) { console.error("Error deleting task", error); }
}
// --- 5. POST A COMMENT (TRIGGERS WEB-SOCKET) ---
async function addComment(taskId) {
    const input = document.getElementById(`comment-input-${taskId}`);
    const content = input.value;
    if (!content) return;
    
    await fetch(`${API_URL}/tasks/${taskId}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // CRITICAL: We pass projectId so the backend knows which room to broadcast to!
        body: JSON.stringify({ user_id: currentUserId, content, projectId: currentProjectId })
    });
    
    input.value = '';
    // Note: We DO NOT call loadTasks() here! The Socket.io listener at the top handles putting it on the screen!
}
// --- NEW: FETCH MEMBERS & POPULATE DROPDOWN ---
async function loadProjectMembers() {
    try {
        const res = await fetch(`${API_URL}/projects/${currentProjectId}/members`);
        const members = await res.json();
        
        const dropdown = document.getElementById('task-assignee');
        // Reset dropdown
        dropdown.innerHTML = '<option value="">Unassigned</option>';
        
        // Add everyone in the project to the list
        members.forEach(member => {
            dropdown.innerHTML += `<option value="${member.id}">${member.username}</option>`;
        });
    } catch (error) { console.error("Error loading members", error); }
}

// --- NEW: INVITE USER ---
async function inviteUser() {
    const email = document.getElementById('invite-email').value;
    if (!email) return;

    try {
        const response = await fetch(`${API_URL}/projects/${currentProjectId}/invite`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email })
        });
        const data = await response.json();
        
        alert(data.message);
        
        if (response.ok) {
            document.getElementById('invite-email').value = '';
            loadProjectMembers(); // Refresh the dropdown so the new user appears!
        }
    } catch (error) { console.error("Error inviting user", error); }
}

// --- UPDATED: CREATE TASK WITH ASSIGNEE ---
// --- CREATE TASK ---
async function createTask() {
    const title = document.getElementById('new-task-title').value;
    const assigned_to = document.getElementById('task-assignee').value; 
    
    if (!title || !currentProjectId) {
        alert("Please enter a task title and make sure a project is selected.");
        return;
    }
    
    try {
        await fetch(`${API_URL}/projects/${currentProjectId}/tasks`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ 
                title, 
                description: '', 
                assigned_to: assigned_to || null 
            })
        });
        
        document.getElementById('new-task-title').value = '';
        document.getElementById('task-assignee').value = ''; 
        loadTasks(); // Reload the board to show the new task!
    } catch (error) {
        console.error("Error creating task:", error);
    }
}