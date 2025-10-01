import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import  { Octokit } from '@octokit/rest';

dotenv.config()


const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_KEY);


export async function registerWebhook(userId, owner, repo, token) {
    const payloadUrl = `${process.env.BACKEND_URL}/webhooks/${userId}`;
    const secret = process.env.WEBHOOK_SECRET;
    const events = [
        "issues",
        "pull_request",
        "pull_request_review",
        "pull_request_review_comment",
        "release"
    ];


    return createGitHubWebhook(owner, repo, payloadUrl, secret, events, token, userId);  
}



async function createGitHubWebhook(owner, repo, payloadUrl, secret, events, token, userId) {
    const octokit = new Octokit({
        auth: token, // Your GitHub PAT
    });

    try {
        const response = await octokit.repos.createWebhook({
            owner,
            repo,
            config: {
                url: payloadUrl,
                content_type: "json", // or "form" for application/x-www-form-urlencoded
                secret: secret, // Optional, but highly recommended for security
                insecure_ssl: "0", // "0" for SSL verification, "1" to disable (not recommended)
            },
            events: events, // Array of event types (e.g., ["push", "pull_request"])
            active: true, // Set to true to activate the webhook
        });

        console.log("Webhook created successfully:", response.data.url);

        
        return response.data;
    } catch (error) {
        console.error("Error creating webhook:", error);
        throw error;
    }
}

export async function getWorkflowById(id) {
    const { data, error } = await supabase
    .from('workflows')
    .select('*')
    .eq('id', id)
    .single();
    if (error) throw error;
    return data;
}