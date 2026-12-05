// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import { ERC721 } from '@openzeppelin/contracts/token/ERC721/ERC721.sol';
import { Base64 } from '@openzeppelin/contracts/utils/Base64.sol';

contract FounderPass is ERC721 {
    constructor() ERC721('Auction3 Cabinet of Curiosities', 'A3CAB') {
        for (uint256 id = 1; id <= 10; ++id) _mint(msg.sender, id);
    }

    function tokenURI(uint256 tokenId) public view override returns (string memory) {
        _requireOwned(tokenId);
        string[10] memory names = [
            'Ammonite Spiral', 'Trilobite Shield', 'Amber Insect Inclusion',
            'Petrified Wood Cross-Section', 'Fossil Fern Impression', 'Brass Surveyor Compass',
            'Enamel Pocket Watch', 'Celestial Brass Astrolabe', 'Blue Porcelain Apothecary Jar',
            'Mechanical Typewriter Key Set'
        ];
        return string.concat('data:application/json;base64,', Base64.encode(bytes(string.concat(
            '{"name":"', names[tokenId - 1], '","description":"A digital collectible inspired by a fossil or antique. No physical item or ownership rights are included."}'
        ))));
    }
}
