// image and video are file names in src/assets/pics and src/assets/videos, a video has the same ratio as its image
// shortTitle is the name at the branch of the blob, slug is in the html while the project is open
// live is optional: without it there is only the GitHub link
// category is "school" or "personal"
// every project has a branch in src/shape/branches.js, in the same order
export const projects = [
	{
		title: "Q42 and Teylers Museum",
		shortTitle: "Q42 and Teylers Museum",
		slug: "q42-and-teylers-museum",
		description: "End of first year project with everything coming together: data driven, UI and UX, progressively enhanced.",
		live: "https://proof-of-concept-p8tg.onrender.com/",
		github: "https://github.com/SebBastiaans/proof-of-concept",
		image: "proof-of-concept.png",
		category: "school",
	},
	{
		title: "Squad page",
		shortTitle: "Squad page",
		slug: "squad-page",
		description: "Making a team overview with a team, using NodeJS and a REST API.",
		live: "https://connect-your-tribe-squad-page-okq6.onrender.com/",
		github: "https://github.com/SebBastiaans/connect-your-tribe-squad-page",
		image: "team-squad-page.png",
		category: "school",
	},
	{
		title: "For the plot",
		shortTitle: "For the plot",
		slug: "for-the-plot",
		description: "A tool to keep track of your trips with friends, with a shared photo and video album. Figuring out how Lovable works.",
		live: "https://for-the-plot.lovable.app/",
		github: "https://github.com/SebBastiaans/for-the-plot",
		image: "for-the-plot.png",
		video: "for-the-plot.mp4",
		category: "personal",
	},
	{
		title: "Automated AI trade tool",
		shortTitle: "Automated AI trade tool",
		slug: "automated-ai-trade-tool",
		description: "Seeing if there is an unlimited money glitch. Using API for live prices.",
		github: "https://github.com/SebBastiaans/ai-trade",
		image: "ai-trade-tool.png",
		video: "ai-trade-tool.mp4",
		category: "personal",
	},
]
