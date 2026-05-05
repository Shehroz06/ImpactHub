# NGO System - Docker Implementation

A Node.js-based NGO Management System with Docker support.

## Features
- User management
- Donation tracking
- Event management
- Volunteer coordination

## Prerequisites
- Docker installed on your system
- Docker Compose (optional, for database setup)

## Quick Start

### Using Docker

1. **Clone the repository:**
```bash
   git clone https://github.com/Shehroz06/NGO-System.git
   cd NGO-System
```

2. **Build the Docker image:**
```bash
   docker build --tag ngo-system:latest .
```

3. **Run the container:**
```bash
   docker run -d -p 3000:3000 ngo-system:latest
```

4. **Access the application:**
   Open browser and navigate to: `http://localhost:3000`

### Using Docker Compose (with Database)

1. **Start all services:**
```bash
   docker-compose up -d
```

2. **Stop all services:**
```bash
   docker-compose down
```

## Docker Commands Reference

### Image Management
```bash
# Build image
docker build --tag ngo-system:latest .

# List images
docker images

# Remove image
docker rmi ngo-system:latest
```

### Container Management
```bash
# Run container
docker run -d -p 3000:3000 ngo-system:latest

# List running containers
docker ps

# Stop container
docker stop [container-id]

# Remove container
docker rm [container-id]

# View logs
docker logs [container-id]
```

## Project Structure