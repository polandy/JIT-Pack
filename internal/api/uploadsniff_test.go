package api_test

import (
	"net/http"
	"testing"
)

// C9e: an upload labelled image/jpeg whose bytes are something else — here a
// page that would run script if ever served as HTML — is refused before it is
// stored, on every picture route.
func TestPictureUploads_RefuseBytesThatAreNotAJPEG(t *testing.T) {
	html := []byte("<!doctype html><script>alert(1)</script>")

	itemSrv, _, _ := newItemImageServer(t)
	avatarSrv, localID := newSingleUserTestServer(t)
	ideaSrv, _ := newIdeaImageServer(t)
	cases := []struct {
		name, url, bearer string
	}{
		{"item image", itemImageURL(itemSrv, "item-camera"), ""},
		{"avatar", avatarURL(avatarSrv, localID), ""},
		{"idea picture", ideaImageURL(ideaSrv, "idea-1", "ii-1"), token(t, userA, testSecret)},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if put := putBytes(t, tc.url, tc.bearer, "image/jpeg", html); put.StatusCode != http.StatusUnprocessableEntity {
				t.Errorf("status = %d, want 422", put.StatusCode)
			}
		})
	}
}
