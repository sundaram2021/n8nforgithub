# GitHubFlow Forge Backend

## Environment Variables

To use the AI-powered content generation features, you need to add the following environment variable to your `.env` file:

```
GEMINI_API_KEY=your_actual_gemini_api_key_here
```

You can obtain a Gemini API key from the [Google AI Studio](https://aistudio.google.com/).

## Features

This backend implements:

1. **Webhook Handling**: Receives GitHub events and triggers workflows
2. **Workflow Execution**: Runs workflows with AI-powered actions
3. **AI Content Generation**: Uses Google's Gemini AI to generate:
   - Issue titles and descriptions
   - Pull request titles and descriptions
   - Comments
   - Release notes
4. **Real-time Sync**: Provides real-time updates for GitHub events and workflow execution via Socket.IO

## Real-time Sync

The backend uses Socket.IO to provide real-time updates for:

- GitHub events as they happen
- Workflow execution status (started, completed, failed)
- Individual node processing status (processing, completed)

See [REALTIME_SYNC.md](../REALTIME_SYNC.md) for detailed documentation on the real-time sync implementation.

## AI Helper Functions

The AI helper functions are located in `src/helpers/ai-helpers.js` and provide:

- `generateIssueContent(context)`: Generates issue title and body
- `generatePRContent(context)`: Generates PR title and description
- `generateCommentContent(context)`: Generates comment content
- `generateReleaseNotes(context)`: Generates release notes
- `generateCommitMessage(context)`: Generates commit messages

Each function falls back to default content if the AI service is unavailable or returns an error.

## Workflow Actions

The workflow service implements the following GitHub actions:

- Issue Management: Create, update, close issues
- Comment Management: Add comments to issues and PRs
- Pull Request Management: Create, update, merge, close PRs
- Release Management: Create, update, delete releases
- Label Management: Add labels to issues and PRs
- Review Management: Add reviewers, approve PRs

Each action uses AI to generate appropriate content when needed.

## Testing

To test the real-time functionality, you can run the test script:

```bash
node test-realtime.js
```

This script will simulate various events and you should see them appear in real-time in the frontend UI.