(function(storyContent) {

    // Create ink story from the content using inkjs
    var story = new inkjs.Story(storyContent);

    var savePoint = "";
    var lastChoiceText = ""; // Track last choice to avoid displaying it

    let savedTheme;
    let globalTagTheme;

    // Global tags - those at the top of the ink file
    // We support:
    //  # theme: dark
    //  # author: Your Name
    var globalTags = story.globalTags;
    if( globalTags ) {
        for(var i=0; i<story.globalTags.length; i++) {
            var globalTag = story.globalTags[i];
            var splitTag = splitPropertyTag(globalTag);

            // THEME: dark
            if( splitTag && splitTag.property == "theme" ) {
                globalTagTheme = splitTag.val;
            }

            // author: Your Name
            else if( splitTag && splitTag.property == "author" ) {
                var byline = document.querySelector('.byline');
                byline.innerHTML = "by "+splitTag.val;
            }
        }
    }

    var storyContainer = document.querySelector('#story');
    var outerScrollContainer = document.querySelector('.outerContainer');

    // page features setup
    setupTheme(globalTagTheme);
    var hasSave = loadSavePoint();
    setupButtons(hasSave);

    // Set initial save point
    savePoint = story.state.toJson();

    // Kick off the start of the story!
    continueStory(true);

    // Initial HUD update
    updateHUD();

    // Main story processing function. Each time this is called it generates
    // all the next content up as far as the next set of choices.
    function continueStory(firstTime) {

        var paragraphIndex = 0;
        var delay = 0.0;

        // Don't over-scroll past new content
        var previousBottomEdge = firstTime ? 0 : contentBottomEdgeY();

        // Generate story text - loop through available content
        while(story.canContinue) {

            // Get ink to generate the next paragraph
            var paragraphText = story.Continue();
            var tags = story.currentTags;

            // Any special tags included with this line
            var customClasses = [];
            for(var i=0; i<tags.length; i++) {
                var tag = tags[i];

                // Detect tags of the form "X: Y". Currently used for IMAGE and CLASS but could be
                // customised to be used for other things too.
                var splitTag = splitPropertyTag(tag);
				splitTag.property = splitTag.property.toUpperCase();

                // AUDIO: src
                if( splitTag && splitTag.property == "AUDIO" ) {
                  if('audio' in this) {
                    this.audio.pause();
                    this.audio.removeAttribute('src');
                    this.audio.load();
                  }
                  this.audio = new Audio(splitTag.val);
                  this.audio.play();
                }

                // AUDIOLOOP: src
                else if( splitTag && splitTag.property == "AUDIOLOOP" ) {
                  if('audioLoop' in this) {
                    this.audioLoop.pause();
                    this.audioLoop.removeAttribute('src');
                    this.audioLoop.load();
                  }
                  this.audioLoop = new Audio(splitTag.val);
                  this.audioLoop.play();
                  this.audioLoop.loop = true;
                }

                // IMAGE: src
                if( splitTag && splitTag.property == "IMAGE" ) {
                    var imageElement = document.createElement('img');
                    imageElement.src = splitTag.val;
                    storyContainer.appendChild(imageElement);

                    imageElement.onload = () => {
                        console.log(`scrollingto ${previousBottomEdge}`)
                        scrollDown(previousBottomEdge)
                    }

                    showAfter(delay, imageElement);
                    delay += 200.0;
                }

                // LINK: url
                else if( splitTag && splitTag.property == "LINK" ) {
                    window.location.href = splitTag.val;
                }

                // LINKOPEN: url
                else if( splitTag && splitTag.property == "LINKOPEN" ) {
                    window.open(splitTag.val);
                }

                // BACKGROUND: src
                else if( splitTag && splitTag.property == "BACKGROUND" ) {
                    outerScrollContainer.style.backgroundImage = 'url('+splitTag.val+')';
                }

                // CLASS: className
                else if( splitTag && splitTag.property == "CLASS" ) {
                    customClasses.push(splitTag.val);
                }

                // CLEAR - removes all existing content.
                // RESTART - clears everything and restarts the story from the beginning
                else if( tag == "CLEAR" || tag == "RESTART" ) {
                    removeAll("p");
                    removeAll("img");

                    // Comment out this line if you want to leave the header visible when clearing
                    setVisible(".header", false);

                    if( tag == "RESTART" ) {
                        restart();
                        return;
                    }
                }
            }
		
		// Check if paragraphText is empty
		if (paragraphText.trim().length == 0) {
                continue; // Skip empty paragraphs
		}
        
            // Skip if this paragraph is just the choice text echoing back
            if (lastChoiceText && paragraphText.trim() === lastChoiceText.trim()) {
                lastChoiceText = ""; // Clear it after skipping once
                continue;
            }

            // Check if this is a vocab section line
            if (paragraphText.includes('VOCAB UNLOCKED') || 
                paragraphText.includes('______________________') ||
                paragraphText.includes('New Vocab Unlocked') ||
                paragraphText.includes('VOCAB')) {
                // Extract vocab before skipping display
                extractVocabTerms(paragraphText);
                continue; // Don't display vocab sections in main story
            }
            
            // Extract vocab terms if present
            extractVocabTerms(paragraphText);

            // Create paragraph element (initially hidden)
            var paragraphElement = document.createElement('p');
            
            // Highlight numbers and important terms in gold
            var processedText = paragraphText;
            // Wrap standalone numbers (like "6 pennies", "2 bushels") in strong tags
            processedText = processedText.replace(/(\d+)\s+(pennies|bushels?|pennies?|acres?|cow|cows|rabbit)/gi, '<strong>$1 $2</strong>');
            // Also highlight percentage values
            processedText = processedText.replace(/(\d+)%/g, '<strong>$1%</strong>');
            
            paragraphElement.innerHTML = processedText;
            
            // Mark sections that should start with drop cap (new major sections)
            if (paragraphText.match(/^(ESSEX|The year is|You stand outside|Your lord still|There is much|You walk the muddy|Some days later|Time passes|Late summer|WINTER|MID AUTUMN|EARLY AUTUMN|LATE AUTUMN|HARVEST|RENT|LEASEHOLDER|As a leaseholder)/i)) {
                paragraphElement.classList.add('section-start');
            }
            
            storyContainer.appendChild(paragraphElement);

            // Add any custom classes derived from ink tags
            for(var i=0; i<customClasses.length; i++)
                paragraphElement.classList.add(customClasses[i]);

            // Fade in paragraph after a short delay
            showAfter(delay, paragraphElement);
            delay += 200.0;
        }

        // Update HUD after displaying content
        updateHUD();

        // Create HTML choices from ink choices
        story.currentChoices.forEach(function(choice) {

            // Create paragraph with anchor element
            var choiceTags = choice.tags;
            var customClasses = [];
            var isClickable = true;
            for(var i=0; i<choiceTags.length; i++) {
                var choiceTag = choiceTags[i];
                var splitTag = splitPropertyTag(choiceTag);
				splitTag.property = splitTag.property.toUpperCase();

                if(choiceTag.toUpperCase() == "UNCLICKABLE"){
                    isClickable = false
                }

                if( splitTag && splitTag.property == "CLASS" ) {
                    customClasses.push(splitTag.val);
                }

            }

            
            var choiceParagraphElement = document.createElement('p');
            choiceParagraphElement.classList.add("choice");

            for(var i=0; i<customClasses.length; i++)
                choiceParagraphElement.classList.add(customClasses[i]);

            if(isClickable){
                choiceParagraphElement.innerHTML = `<a href='#'>${choice.text}</a>`
            }else{
                choiceParagraphElement.innerHTML = `<span class='unclickable'>${choice.text}</span>`
            }
            storyContainer.appendChild(choiceParagraphElement);

            // Fade choice in after a short delay
            showAfter(delay, choiceParagraphElement);
            delay += 200.0;

            // Click on choice
            if(isClickable){
                var choiceAnchorEl = choiceParagraphElement.querySelectorAll("a")[0];
                choiceAnchorEl.addEventListener("click", function(event) {

                    // Don't follow <a> link
                    event.preventDefault();

                    // Extend height to fit
                    // We do this manually so that removing elements and creating new ones doesn't
                    // cause the height (and therefore scroll) to jump backwards temporarily.
                    storyContainer.style.height = contentBottomEdgeY()+"px";

                    // Remove all existing choices
                    removeAll(".choice");

                    // Store choice text to skip it in next render
                    lastChoiceText = choice.text;

                    // Log choice to journal
                    addJournalEntry(choice.text);

                    // Tell the story where to go next
                    story.ChooseChoiceIndex(choice.index);

                    // This is where the save button will save from
                    savePoint = story.state.toJson();

                    // Update HUD with new stats
                    updateHUD();

                    // Aaand loop
                    continueStory();
                });
            }
        });

		// Unset storyContainer's height, allowing it to resize itself
		storyContainer.style.height = "";

        if( !firstTime )
            scrollDown(previousBottomEdge);

    }

    function restart() {
        story.ResetState();

        setVisible(".header", true);

        // set save point to here
        savePoint = story.state.toJson();

        continueStory(true);

        outerScrollContainer.scrollTo(0, 0);
    }

    // -----------------------------------
    // Various Helper functions
    // -----------------------------------

    // Detects whether the user accepts animations
    function isAnimationEnabled() {
        return window.matchMedia('(prefers-reduced-motion: no-preference)').matches;
    }

    // Fades in an element after a specified delay
    function showAfter(delay, el) {
        if( isAnimationEnabled() ) {
            el.classList.add("hide");
            setTimeout(function() { el.classList.remove("hide") }, delay);
        } else {
            // If the user doesn't want animations, show immediately
            el.classList.remove("hide");
        }
    }

    // Scrolls the page down, but no further than the bottom edge of what you could
    // see previously, so it doesn't go too far.
    function scrollDown(previousBottomEdge) {
        // Disable auto-scroll - let user scroll manually
        return;
        
        /* Original auto-scroll code disabled
        // If the user doesn't want animations, let them scroll manually
        if ( !isAnimationEnabled() ) {
            return;
        }

        // Line up top of screen with the bottom of where the previous content ended
        var target = previousBottomEdge;

        // Can't go further than the very bottom of the page
        var limit = outerScrollContainer.scrollHeight - outerScrollContainer.clientHeight;
        if( target > limit ) target = limit;

        var start = outerScrollContainer.scrollTop;

        var dist = target - start;
        var duration = 300 + 300*dist/100;
        var startTime = null;
        function step(time) {
            if( startTime == null ) startTime = time;
            var t = (time-startTime) / duration;
            var lerp = 3*t*t - 2*t*t*t; // ease in/out
            outerScrollContainer.scrollTo(0, (1.0-lerp)*start + lerp*target);
            if( t < 1 ) requestAnimationFrame(step);
        }
        requestAnimationFrame(step);
        */
    }

    // The Y coordinate of the bottom end of all the story content, used
    // for growing the container, and deciding how far to scroll.
    function contentBottomEdgeY() {
        var bottomElement = storyContainer.lastElementChild;
        return bottomElement ? bottomElement.offsetTop + bottomElement.offsetHeight : 0;
    }

    // Remove all elements that match the given selector. Used for removing choices after
    // you've picked one, as well as for the CLEAR and RESTART tags.
    function removeAll(selector)
    {
        var allElements = storyContainer.querySelectorAll(selector);
        for(var i=0; i<allElements.length; i++) {
            var el = allElements[i];
            el.parentNode.removeChild(el);
        }
    }

    // Used for hiding and showing the header when you CLEAR or RESTART the story respectively.
    function setVisible(selector, visible)
    {
        var allElements = storyContainer.querySelectorAll(selector);
        for(var i=0; i<allElements.length; i++) {
            var el = allElements[i];
            if( !visible )
                el.classList.add("invisible");
            else
                el.classList.remove("invisible");
        }
    }

    // Helper for parsing out tags of the form:
    //  # PROPERTY: value
    // e.g. IMAGE: source path
    function splitPropertyTag(tag) {
        var propertySplitIdx = tag.indexOf(":");
        if( propertySplitIdx != null ) {
            var property = tag.substr(0, propertySplitIdx).trim();
            var val = tag.substr(propertySplitIdx+1).trim();
            return {
                property: property,
                val: val
            };
        }

        return null;
    }

    // Update HUD with current game stats
    function updateHUD() {
        try {
            var moneyEl = document.getElementById('money-value');
            var grainEl = document.getElementById('grain-value');
            var livestockEl = document.getElementById('livestock-value');
            var healthEl = document.getElementById('health-value');
            var reputationEl = document.getElementById('reputation-value');
            var statusEl = document.getElementById('status-value');
            var weatherEl = document.getElementById('weather-value');

            if (moneyEl) moneyEl.textContent = story.variablesState.$('money') || 0;
            if (grainEl) grainEl.textContent = story.variablesState.$('grain') || 0;
            if (livestockEl) livestockEl.textContent = story.variablesState.$('livestock') || 0;
            if (healthEl) healthEl.textContent = (story.variablesState.$('health') || 100) + '%';
            if (reputationEl) reputationEl.textContent = (story.variablesState.$('reputation') || 100) + '%';
            if (statusEl) {
                var status = story.variablesState.$('status') || 'Villein';
                statusEl.textContent = status.charAt(0).toUpperCase() + status.slice(1);
            }
            
            // Weather tracking based on story content
            if (weatherEl) {
                // You can set this via a tag in your Ink story like # WEATHER: Rainy
                // For now, we'll detect mentions of weather in recent text
                var recentText = storyContainer.textContent.toLowerCase();
                if (recentText.includes('rain') || recentText.includes('wet')) {
                    weatherEl.textContent = 'Rainy';
                } else if (recentText.includes('snow') || recentText.includes('cold')) {
                    weatherEl.textContent = 'Snowy';
                } else if (recentText.includes('sun') || recentText.includes('clear')) {
                    weatherEl.textContent = 'Clear';
                } else if (recentText.includes('storm')) {
                    weatherEl.textContent = 'Stormy';
                } else {
                    weatherEl.textContent = 'Fair';
                }
            }
        } catch(e) {
            console.debug('HUD update skipped:', e);
        }
    }
    
    // Extract vocabulary terms from text
    function extractVocabTerms(text) {
        // Look for vocab pattern: "— Term: definition" or "—Term: definition"
        var lines = text.split('\n');
        for (var i = 0; i < lines.length; i++) {
            var line = lines[i].trim();
            
            // Match lines that start with — or –
            if (line.match(/^[—–]\s*.+:\s*.+/)) {
                var parts = line.substring(1).split(':'); // Remove the — and split
                if (parts.length >= 2) {
                    var term = parts[0].trim();
                    var definition = parts.slice(1).join(':').trim();
                    addVocabEntry(term, definition);
                }
            }
            
            // Match "Fun fact:" entries
            if (line.toLowerCase().includes('fun fact:')) {
                var factMatch = line.match(/fun fact:\s*(.+)/i);
                if (factMatch) {
                    addVocabEntry('Fun Fact', factMatch[1].trim());
                }
            }
        }
    }
    
    // Add a vocabulary entry to the vocab panel
    function addVocabEntry(term, definition) {
        var vocabList = document.getElementById('vocab-list');
        if (!vocabList) return;
        
        // Remove placeholder text if it exists
        var placeholder = vocabList.querySelector('p');
        if (placeholder && placeholder.textContent.includes('will unlock')) {
            placeholder.remove();
        }
        
        // Check if term already exists
        var existingTerms = vocabList.querySelectorAll('.vocab-term');
        for (var i = 0; i < existingTerms.length; i++) {
            if (existingTerms[i].textContent === term) {
                return; // Already added
            }
        }
        
        var entry = document.createElement('div');
        entry.style.marginBottom = '1rem';
        entry.style.padding = '0.8rem';
        entry.style.background = 'rgba(0,0,0,0.2)';
        entry.style.borderLeft = '3px solid var(--accent-gold)';
        entry.style.borderRadius = '3px';
        
        var termEl = document.createElement('div');
        termEl.className = 'vocab-term';
        termEl.style.color = 'var(--accent-gold)';
        termEl.style.fontWeight = 'bold';
        termEl.style.marginBottom = '0.3rem';
        termEl.textContent = term;
        
        var defEl = document.createElement('div');
        defEl.className = 'vocab-def';
        defEl.style.color = '#aaa';
        defEl.style.fontSize = '0.9rem';
        defEl.textContent = definition;
        
        entry.appendChild(termEl);
        entry.appendChild(defEl);
        vocabList.appendChild(entry);
    }
    
    // Add a journal entry
    function addJournalEntry(text) {
        var journal = document.getElementById('journal-entries');
        if (!journal) return;
        
        var entry = document.createElement('p');
        entry.style.color = '#888';
        entry.style.fontSize = '0.9rem';
        entry.style.borderLeft = '2px solid var(--accent-gold)';
        entry.style.paddingLeft = '1rem';
        entry.style.marginTop = '1rem';
        entry.textContent = '• ' + text;
        
        journal.appendChild(entry);
    }

    // Loads save state if exists in the browser memory
    function loadSavePoint() {

        try {
            let savedState = window.localStorage.getItem('save-state');
            if (savedState) {
                story.state.LoadJson(savedState);
                return true;
            }
        } catch (e) {
            console.debug("Couldn't load save state");
        }
        return false;
    }

    // Detects which theme (light or dark) to use
    function setupTheme(globalTagTheme) {

        // load theme from browser memory
        var savedTheme;
        try {
            savedTheme = window.localStorage.getItem('theme');
        } catch (e) {
            console.debug("Couldn't load saved theme");
        }

        // Check whether the OS/browser is configured for dark mode
        var browserDark = window.matchMedia("(prefers-color-scheme: dark)").matches;

        if (savedTheme === "dark"
            || (savedTheme == undefined && globalTagTheme === "dark")
            || (savedTheme == undefined && globalTagTheme == undefined && browserDark))
            document.body.classList.add("dark");
    }

    // Used to hook up the functionality for global functionality buttons
    function setupButtons(hasSave) {

        let rewindEl = document.getElementById("rewind");
        if (rewindEl) rewindEl.addEventListener("click", function(event) {
            removeAll("p");
            removeAll("img");
            setVisible(".header", false);
            restart();
        });

        let saveEl = document.getElementById("save");
        if (saveEl) saveEl.addEventListener("click", function(event) {
            try {
                window.localStorage.setItem('save-state', savePoint);
                document.getElementById("reload").removeAttribute("disabled");
                window.localStorage.setItem('theme', document.body.classList.contains("dark") ? "dark" : "");
            } catch (e) {
                console.warn("Couldn't save state");
            }

        });

        let reloadEl = document.getElementById("reload");
        if (!hasSave) {
            reloadEl.setAttribute("disabled", "disabled");
        }
        reloadEl.addEventListener("click", function(event) {
            if (reloadEl.getAttribute("disabled"))
                return;

            removeAll("p");
            removeAll("img");
            try {
                let savedState = window.localStorage.getItem('save-state');
                if (savedState) story.state.LoadJson(savedState);
            } catch (e) {
                console.debug("Couldn't load save state");
            }
            continueStory(true);
        });

        let themeSwitchEl = document.getElementById("theme-switch");
        if (themeSwitchEl) themeSwitchEl.addEventListener("click", function(event) {
            document.body.classList.add("switched");
            document.body.classList.toggle("dark");
        });
    }

    // Tab switching for info panels
    var tabButtons = document.querySelectorAll('.tab-btn');
    if (tabButtons.length > 0) {
        tabButtons.forEach(function(btn) {
            btn.addEventListener('click', function() {
                var tab = btn.getAttribute('data-tab');
                
                tabButtons.forEach(function(b) {
                    b.classList.remove('active');
                });
                btn.classList.add('active');
                
                var panels = document.querySelectorAll('.panel-section');
                panels.forEach(function(p) {
                    p.classList.remove('active');
                });
                
                var targetPanel = document.getElementById(tab + '-panel');
                if (targetPanel) {
                    targetPanel.classList.add('active');
                }
            });
        });
    }

})(storyContent);


/* ===== PANEL COLLAPSE CONTROLLER ===== */
document.addEventListener("DOMContentLoaded", function(){
  const wrapper = document.getElementById("game-wrapper");
  const btn = document.getElementById("panel-toggle");
  if(!wrapper || !btn) return;

  function setCollapsed(collapsed){
    wrapper.classList.toggle("panel-collapsed", collapsed);
    btn.textContent = collapsed ? "⟨" : "⟩";
    btn.setAttribute("aria-expanded", !collapsed);
  }

  btn.addEventListener("click", ()=>{
    setCollapsed(!wrapper.classList.contains("panel-collapsed"));
  });

  setCollapsed(true);
});
