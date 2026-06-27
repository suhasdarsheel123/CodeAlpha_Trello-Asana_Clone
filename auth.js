const API_URL = 'http://localhost:5000/api';

// Toggle between Login and Register forms
function toggleForms() {
    const loginForm = document.getElementById('login-form');
    const registerForm = document.getElementById('register-form');
    const title = document.getElementById('auth-title');

    if (loginForm.style.display === 'none') {
        loginForm.style.display = 'flex';
        registerForm.style.display = 'none';
        title.innerText = 'Welcome Back';
    } else {
        loginForm.style.display = 'none';
        registerForm.style.display = 'flex';
        title.innerText = 'Create an Account';
    }
}

// Handle Registration
async function register() {
    const username = document.getElementById('reg-username').value;
    const email = document.getElementById('reg-email').value;
    const password = document.getElementById('reg-password').value;

    if (!username || !email || !password) return alert("Please fill all fields");

    try {
        const response = await fetch(`${API_URL}/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username, email, password })
        });

        const data = await response.json();
        if (response.ok) {
            alert("Registration successful! You can now log in.");
            toggleForms(); // Switch back to login view
        } else {
            alert(data.message || "Registration failed");
        }
    } catch (error) {
        console.error("Error:", error);
    }
}

// Handle Login
async function login() {
    const email = document.getElementById('login-email').value;
    const password = document.getElementById('login-password').value;

    if (!email || !password) return alert("Please fill all fields");

    try {
        const response = await fetch(`${API_URL}/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password })
        });

        const data = await response.json();
        
        if (response.ok) {
            // SUCCESS! Save the user details securely in the browser
            localStorage.setItem('task_manager_user_id', data.userId);
            localStorage.setItem('task_manager_username', data.username);
            
            // Redirect to the main project board
            window.location.href = 'index.html';
        } else {
            alert(data.message || "Login failed");
        }
    } catch (error) {
        console.error("Error:", error);
    }
}